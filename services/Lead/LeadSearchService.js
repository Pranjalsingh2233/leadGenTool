const ApiUsage = require("../../models/apiUsage");
const ExpressError = require("../../utils/expressError");
const { getCountriesFromAPI, getGeocodeAddress } = require("../../utils/countryAPI");
const { getBusinessData, getLocationData } = require("../../utils/dataForSeoAPI");
const { formatBusiness } = require("../../utils/helpers");

const searchLeadsService = async (
  user,
  {
    keyword,
    categories = [],
    location = "",
    limit = 10,
    minRating = 0,
    isClaimed,
    orderBy = "rating.value,desc",
  }
) => {
  if (!user) {
    throw new ExpressError(401, "Not authenticated. Please log in.");
  }

  if (!keyword || !location) {
    throw new ExpressError(400, "keyword and location are required");
  }

  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 10));

  // 1 credit per 25 leads requested (minimum 1 credit per search)
  const creditsRequired = Math.max(1, Math.ceil(safeLimit / 25));

  if ((user.credits ?? 0) < creditsRequired) {
    throw new ExpressError(
      402,
      `Insufficient credits. This search requires ${creditsRequired} credit(s), but you have ${user.credits ?? 0} remaining.`
    );
  }

  const geo = await getGeocodeAddress(location);
  if (!geo || !geo.lat || !geo.lon) {
    throw new ExpressError(
      400,
      `Could not geocode location "${location}". Please try another state or country.`
    );
  }
  const { lat, lon, radius } = geo;

  const payload = [
    {
      title: keyword,
      description: keyword,
      location_coordinate: `${lat},${lon},${radius}`,
      ...(categories.length && { categories }),
      is_claimed: isClaimed ?? true,
      ...(minRating > 0 && { filters: [["rating.value", ">", minRating]] }),
      order_by: [orderBy],
      limit: safeLimit,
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
      totalCount: result?.total_count ?? 0,
      returnedCount: businesses.length,
      offset: result?.offset ?? 0,
      nextPageToken: result?.offset_token ?? null,
      cost: apiRes?.cost ?? null,
      timeTaken: apiRes?.time ?? null,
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
