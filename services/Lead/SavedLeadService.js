const Business = require("../../models/business");
const Lead = require("../../models/savedLead");
const List = require("../../models/list");
const ExpressError = require("../../utils/expressError");

const ALLOWED_STATUSES = [
  "New",
  "Contacted",
  "Qualified",
  "Proposal Sent",
  "Negotiation",
  "Closed Won",
  "Closed Lost",
  "Not Interested",
];

const saveLeadsService = async (userId, { businesses, listId, listIds }) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  if (!Array.isArray(businesses) || businesses.length === 0) {
    throw new ExpressError(400, "Data is required");
  }

  const requestedListIds = [
    ...(Array.isArray(listIds) ? listIds : []),
    ...(listId ? [listId] : []),
  ].filter(Boolean);

  let validListIds = [];
  if (requestedListIds.length > 0) {
    const ownedLists = await List.find({
      _id: { $in: requestedListIds },
      user: userId,
    }).select("_id");
    validListIds = ownedLists.map((l) => l._id);
  }

  // Deduplicate incoming businesses in memory so bulkWrite doesn't duplicate ops
  const uniqueMap = new Map();
  businesses.forEach((b, idx) => {
    const key = b.cid
      ? `cid:${b.cid}`
      : b.placeId
      ? `placeId:${b.placeId}`
      : `fallback:${b.name || "Unknown"}::${b.addressDetails?.city || idx}`;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, b);
    }
  });

  const uniqueBusinesses = Array.from(uniqueMap.values());
  const nowTs = Date.now();
  const businessFilters = [];
  const businessOps = [];

  uniqueBusinesses.forEach((b, idx) => {
    const filter = b.cid
      ? { "customFields.cid": b.cid }
      : b.placeId
      ? { "customFields.placeId": b.placeId }
      : { name: b.name || "Unknown", "address.city": b.addressDetails?.city || "" };

    const businessName = b.name || "Unknown";
    const baseSlug = businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const uniqueSuffix = b.cid || b.placeId || `${nowTs}-${idx}`;
    const slug = `${baseSlug || "business"}-${uniqueSuffix}`.toLowerCase();

    businessFilters.push(filter);
    businessOps.push({
      updateOne: {
        filter,
        update: {
          $setOnInsert: {
            name: businessName,
            slug,
            description: b.description || "",
            industry: b.category || "",
            email: b.emails?.[0] || "",
            phone: b.phone || "",
            website: b.website || "",
            logo: b.logo || "",
            address: {
              street: b.addressDetails?.street || "",
              city: b.addressDetails?.city || "",
              state: b.addressDetails?.region || "",
              country: b.addressDetails?.countryCode || "",
              postalCode: b.addressDetails?.zip || "",
            },
            customFields: {
              cid: b.cid || "",
              placeId: b.placeId || "",
              googleMapsUrl: b.googleMapsUrl || "",
              mainImage: b.mainImage || "",
              ratingValue: String(b.rating?.value ?? ""),
              totalReviews: String(b.rating?.totalReviews ?? ""),
              currentStatus: b.currentStatus || "",
            },
          },
        },
        upsert: true,
      },
    });
  });

  if (businessOps.length > 0) {
    await Business.bulkWrite(businessOps, { ordered: false });
  }

  const businessDocs = await Business.find({ $or: businessFilters })
    .select("_id name")
    .lean();

  if (businessDocs.length === 0) {
    return { savedCount: 0, leads: [] };
  }

  const leadOps = businessDocs.map((doc) => ({
    updateOne: {
      filter: { business: doc._id, user: userId },
      update: {
        $setOnInsert: { business: doc._id, user: userId },
        ...(validListIds.length > 0 && {
          $addToSet: { listIds: { $each: validListIds } },
        }),
      },
      upsert: true,
    },
  }));

  await Lead.bulkWrite(leadOps, { ordered: false });

  const businessIds = businessDocs.map((d) => d._id);
  const nameByBizId = new Map(businessDocs.map((d) => [String(d._id), d.name]));

  const savedLeads = await Lead.find({
    user: userId,
    business: { $in: businessIds },
  })
    .select("_id business status listIds")
    .lean();

  const results = savedLeads.map((savedLead) => ({
    businessId: savedLead.business,
    savedLeadId: savedLead._id,
    name: nameByBizId.get(String(savedLead.business)) || "Unknown",
    status: savedLead.status,
    listIds: savedLead.listIds,
  }));

  return {
    savedCount: results.length,
    leads: results,
  };
};

const getSavedLeadsService = async (userId, { listId } = {}) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  const query = { user: userId };
  if (listId) {
    query.listIds = listId;
  }

  const leads = await Lead.find(query)
    .populate("business")
    .populate("listIds", "name color")
    .sort({ createdAt: -1 })
    .lean();

  return {
    count: leads.length,
    leads,
  };
};

const updateSavedLeadService = async (userId, leadId, { status, listIds, notes }) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  if (status && !ALLOWED_STATUSES.includes(status)) {
    throw new ExpressError(400, "Invalid status value");
  }

  const updateFields = {};
  if (status) updateFields.status = status;
  if (listIds !== undefined) {
    if (!Array.isArray(listIds)) {
      throw new ExpressError(400, "listIds must be an array");
    }
    const ownedLists = await List.find({
      _id: { $in: listIds },
      user: userId,
    }).select("_id");
    updateFields.listIds = ownedLists.map((l) => l._id);
  }
  if (notes !== undefined) updateFields.notes = notes;

  const lead = await Lead.findOneAndUpdate(
    { _id: leadId, user: userId },
    { $set: updateFields },
    { new: true }
  )
    .populate("business")
    .populate("listIds", "name color");

  if (!lead) {
    throw new ExpressError(404, "Saved lead not found");
  }

  return lead;
};

const deleteSavedLeadService = async (userId, leadId) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  const lead = await Lead.findOneAndDelete({ _id: leadId, user: userId });
  if (!lead) {
    throw new ExpressError(404, "Saved lead not found");
  }

  return { message: "Lead removed successfully" };
};

module.exports = {
  saveLeadsService,
  getSavedLeadsService,
  updateSavedLeadService,
  deleteSavedLeadService,
};
