const crypto = require("crypto");
const ApiUsage = require("../../models/apiUsage");
const ExpressError = require("../../utils/expressError");
const { getCache, setCache } = require("../../config/redis");
const { getCountriesFromAPI, getGeocodeAddress } = require("../../utils/countryAPI");
const { getBusinessData, getLocationData } = require("../../utils/dataForSeoAPI");
const { formatBusiness } = require("../../utils/helpers");

const DEFAULT_CACHE_TTL_SECONDS = parseInt(process.env.SEARCH_CACHE_TTL_SECONDS, 10) || 86400;

const buildSearchCacheKey = ({
  keyword,
  location,
  countryCode,
  locationCoordinate,
  categories,
  limit,
  minRating,
  isClaimed,
  hasWebsite,
  noWebsite,
  hasPhone,
  orderBy,
  offset,
  offsetToken,
}) => {
  const normalized = {
    keyword: String(keyword || "").trim().toLowerCase(),
    location: locationCoordinate ? "" : String(location || "").trim().toLowerCase(),
    countryCode: String(countryCode || "").trim().toLowerCase(),
    locationCoordinate: String(locationCoordinate || "").trim(),
    categories: Array.isArray(categories) ? [...categories].sort() : [],
    limit,
    minRating: Number(minRating) || 0,
    isClaimed: isClaimed ?? true,
    hasWebsite: Boolean(hasWebsite && !noWebsite),
    noWebsite: Boolean(noWebsite && !hasWebsite),
    hasPhone: Boolean(hasPhone),
    orderBy: String(orderBy || "rating.value,desc"),
    page: offsetToken ? `token:${offsetToken}` : `offset:${Number(offset) || 0}`,
  };
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(normalized))
    .digest("hex");
  return `leadsearch:v1:${hash}`;
};

const buildDataForSeoFilters = ({ minRating, hasWebsite, noWebsite, hasPhone }) => {
  const conditions = [];
  if (Number(minRating) > 0) {
    conditions.push(["rating.value", ">=", Number(minRating)]);
  }
  if (hasWebsite && !noWebsite) {
    conditions.push(["domain", "<>", null]);
  } else if (noWebsite && !hasWebsite) {
    conditions.push(["domain", "=", null]);
  }
  if (hasPhone) {
    conditions.push(["phone", "<>", null]);
  }

  const filters = [];
  conditions.forEach((cond, idx) => {
    if (idx > 0) filters.push("and");
    filters.push(cond);
  });
  return filters;
};

const searchLeadsService = async (
  user,
  {
    keyword,
    categories = [],
    location = "",
    countryCode = "",
    locationCoordinate = "",
    offset = 0,
    offsetToken = null,
    limit = 10,
    minRating = 0,
    isClaimed,
    hasWebsite = false,
    noWebsite = false,
    hasPhone = false,
    orderBy = "rating.value,desc",
    refresh = false,
  }
) => {
  if (!user) {
    throw new ExpressError(401, "Not authenticated. Please log in.");
  }

  if (!keyword || (!location && !locationCoordinate)) {
    throw new ExpressError(400, "keyword and location are required");
  }

  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 10));
  const cacheKey = buildSearchCacheKey({
    keyword,
    location,
    countryCode,
    locationCoordinate,
    categories,
    limit: safeLimit,
    minRating,
    isClaimed,
    hasWebsite,
    noWebsite,
    hasPhone,
    orderBy,
    offset,
    offsetToken,
  });

  // 1. Check Redis cache first (skip DataForSEO & Nominatim completely on hit)
  if (!refresh) {
    const cached = await getCache(cacheKey);
    if (cached && Array.isArray(cached.businesses)) {
      return {
        meta: {
          ...cached.meta,
          cached: true,
          creditsUsed: 0,
          creditsRemaining: user.credits,
        },
        businesses: cached.businesses,
      };
    }
  }

  // 1 credit per 25 leads requested (minimum 1 credit per search)
  const creditsRequired = Math.max(1, Math.ceil(safeLimit / 25));

  if ((user.credits ?? 0) < creditsRequired) {
    throw new ExpressError(
      402,
      `Insufficient credits. This search requires ${creditsRequired} credit(s), but you have ${user.credits ?? 0} remaining.`
    );
  }

  let coordinateStr = locationCoordinate;
  if (!coordinateStr) {
    const geo = await getGeocodeAddress(location, countryCode);
    if (!geo || !geo.lat || !geo.lon) {
      throw new ExpressError(
        400,
        `Could not geocode location "${location}". Please try another state or country.`
      );
    }
    coordinateStr = `${geo.lat},${geo.lon},${geo.radius}`;
  }

  const filters = buildDataForSeoFilters({
    minRating,
    hasWebsite,
    noWebsite,
    hasPhone,
  });

  const payload = [
    {
      title: keyword,
      description: keyword,
      location_coordinate: coordinateStr,
      ...(categories.length && { categories }),
      is_claimed: isClaimed ?? true,
      ...(filters.length > 0 && { filters }),
      order_by: [orderBy],
      limit: safeLimit,
      ...(offsetToken
        ? { offset_token: offsetToken }
        : Number(offset) > 0
        ? { offset: Number(offset) }
        : {}),
    },
  ];

  const apiRes = await getBusinessData(payload);
  const task = apiRes?.tasks?.[0];

  if (!task || task.status_code !== 20000) {
    const err = new ExpressError(502, task?.status_message || "Failed getting lead");
    err.statusCode = task?.status_code;
    throw err;
  }

  const result = task.result?.[0];
  const rawItems = result?.items || [];
  const businesses = rawItems.map(formatBusiness);

  // Store search result in Redis for future identical searches
  const baseMeta = {
    totalCount: result?.total_count ?? 0,
    returnedCount: businesses.length,
    offset: result?.offset ?? 0,
    nextPageToken: result?.offset_token ?? null,
    locationCoordinate: coordinateStr,
    cost: apiRes?.cost ?? null,
    timeTaken: apiRes?.time ?? null,
  };
  await setCache(cacheKey, { meta: baseMeta, businesses }, DEFAULT_CACHE_TTL_SECONDS);

  // Deduct credits and log API usage after successful DataForSEO response
  await user.deductCredits(creditsRequired);
  await ApiUsage.create({
    user: user._id,
    endpoint: "/lead/search",
    keyword,
    location,
    resultsCount: businesses.length,
    creditsUsed: creditsRequired,
    apiCost: Number(apiRes?.cost ?? 0),
  });

  return {
    meta: {
      ...baseMeta,
      cached: false,
      creditsUsed: creditsRequired,
      creditsRemaining: user.credits,
    },
    businesses,
  };
};

const getCountriesService = async () => {
  return await getCountriesFromAPI();
};

const getStatesService = async (countryCode) => {
  if (!countryCode) {
    throw new ExpressError(400, "Please select country code");
  }

  const response = await getLocationData(countryCode);
  if (response.status_code !== 20000) {
    throw new ExpressError(400, response.status_message || "Something went wrong");
  }

  return response.result || [];
};

module.exports = {
  searchLeadsService,
  getCountriesService,
  getStatesService,
};
