const axios = require('axios');
const logger = require('./logger');

const getCountriesFromAPI = async () => {
    try {
        const { data } = await axios.get("https://www.apicountries.com/countries");

        const formattedCountries = data.map(country => ({
            name: country.name,
            isoCode: country.alpha2Code
        }));

        return formattedCountries;
    } catch (error) {
        const apiErrorDetails = error.response?.data || error.message;
        logger.error("Failed to fetch countries", { details: apiErrorDetails });
        throw error;
    }
}

/**
 * Geocodes a location string using the Mapbox Geocoding API.
 * @param {string} location - The address or place name to geocode.
 * @returns {Promise<{ latitude: number, longitude: number } | null>} - Coordinates or null if not found.
 */
const getGeocodingFromMapbox = async (location) => {
    try {
        const accessToken = process.env.MAPBOX_ACCESS_TOKEN;
        const encodedLocation = encodeURIComponent(location);
        const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodedLocation}.json?access_token=${accessToken}&limit=1`;

        const { data } = await axios.get(url);

        if (!data.features || data.features.length === 0) {
            return null;
        }

        const [longitude, latitude] = data.features[0].geometry.coordinates;

        return { latitude, longitude };
    } catch (error) {
        const apiErrorDetails = error.response?.data || error.message;
        console.error("Failed to geocode location with Mapbox", { details: apiErrorDetails });
        throw error;
    }
};

const queryNominatim = async (query, countryCode = "") => {
    const baseUrl = "https://nominatim.openstreetmap.org/search";
    const params = new URLSearchParams({
        addressdetails: "1",
        q: query,
        format: "jsonv2",
        limit: "1",
    });
    if (countryCode) {
        params.set("countrycodes", String(countryCode).trim().toLowerCase());
    }

    const { data } = await axios.get(`${baseUrl}?${params}`, {
        headers: {
            "User-Agent": "LeadGenPro/1.0 (lead-search-geocoder)",
        },
        timeout: 10000,
    });

    return Array.isArray(data) && data.length > 0 ? data[0] : null;
};

const ADMIN_SUFFIX_REGEX = /\b(division|district|subdistrict|sub-district|tehsil|taluka|taluk|mandal|block|municipality|metropolitan area|urban area)\b/gi;

const cleanSegment = (segment) =>
    String(segment)
        .replace(/\([^)]*\)/g, "")
        .replace(ADMIN_SUFFIX_REGEX, "")
        .replace(/\s+/g, " ")
        .trim();

const getGeocodeAddress = async function (address, countryCode = "") {
    if (!address || !String(address).trim()) {
        return null;
    }

    const radiusMap = {
        country: 500,
        state: 50,
        region: 50,
        province: 50,
        state_district: 30,
        district: 30,
        county: 30,
        municipality: 20,
        city: 15,
        town: 8,
        borough: 8,
        village: 4,
        suburb: 4,
        neighbourhood: 1.5,
        road: 0.5,
    };

    const rawAddress = String(address).trim();
    const rawParts = rawAddress
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
    const cleanedParts = rawParts.map(cleanSegment).filter(Boolean);

    try {
        // 1. Try cleaned hierarchy first if suffixes like "Division" were stripped, else raw address
        const cleanedQuery = cleanedParts.join(", ");
        let match = null;

        if (cleanedQuery && cleanedQuery.toLowerCase() !== rawAddress.toLowerCase()) {
            match = await queryNominatim(cleanedQuery, countryCode);
        }

        // 2. Fallback to exact raw query
        if (!match) {
            match = await queryNominatim(rawAddress, countryCode);
        }

        // 3. If 3+ parts (e.g. "Local Area, State, Country"), try "Local Area, Country" before trying "State, Country"
        if (!match && cleanedParts.length >= 3) {
            match = await queryNominatim(
                `${cleanedParts[0]}, ${cleanedParts[cleanedParts.length - 1]}`,
                countryCode
            );
            if (!match) {
                match = await queryNominatim(cleanedParts.slice(1).join(", "), countryCode);
            }
        }

        // 4. Fallback to Mapbox if configured (never silently fall back to whole country for a city/state query)
        if (!match && process.env.MAPBOX_ACCESS_TOKEN) {
            const mb = await getGeocodingFromMapbox(cleanedQuery || rawAddress);
            if (mb) {
                return { lat: mb.latitude, lon: mb.longitude, radius: rawParts.length > 1 ? 25 : 500 };
            }
        }

        if (!match || !match.lat || !match.lon) {
            return null;
        }

        const placeType = match.addresstype || match.type;
        const defaultRadius = rawParts.length > 1 ? 25 : 500;
        const radius = radiusMap[placeType] || defaultRadius;

        return { lat: match.lat, lon: match.lon, radius };
    } catch (error) {
        logger.error("Error during geocoding:", error.message);
        return null;
    }
};

module.exports = { getCountriesFromAPI, getGeocodingFromMapbox, getGeocodeAddress };
