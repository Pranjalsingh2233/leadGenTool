"use strict";
const Stripe = require("stripe");
const logger = require("../utils/logger.js");

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || "sk_test_placeholder";

if (!process.env.STRIPE_SECRET_KEY && process.env.NODE_ENV !== "test") {
  logger.warn("STRIPE_SECRET_KEY is not defined in environment variables. Using placeholder key.");
}

const stripe = new Stripe(stripeSecretKey, {
  apiVersion: "2024-06-20",
});

module.exports = stripe;
