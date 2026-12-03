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

  const results = [];

  for (const b of businesses) {
    const filter = b.cid
      ? { "customFields.cid": b.cid }
      : { "customFields.placeId": b.placeId };

    const businessName = b.name || "Unknown";
    const slug = `${businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${Date.now()}`;

    const businessDoc = await Business.findOneAndUpdate(
      filter,
      {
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
          customFields: new Map([
            ["cid", b.cid || ""],
            ["placeId", b.placeId || ""],
            ["googleMapsUrl", b.googleMapsUrl || ""],
            ["mainImage", b.mainImage || ""],
            ["ratingValue", String(b.rating?.value ?? "")],
            ["totalReviews", String(b.rating?.totalReviews ?? "")],
            ["currentStatus", b.currentStatus || ""],
          ]),
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );

    const leadUpdate = {
      $setOnInsert: { business: businessDoc._id, user: userId },
    };
    if (validListIds.length > 0) {
      leadUpdate.$addToSet = { listIds: { $each: validListIds } };
    }

    const savedLead = await Lead.findOneAndUpdate(
      { business: businessDoc._id, user: userId },
      leadUpdate,
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );

    results.push({
      businessId: businessDoc._id,
      savedLeadId: savedLead._id,
      name: businessDoc.name,
      status: savedLead.status,
      listIds: savedLead.listIds,
    });
  }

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
