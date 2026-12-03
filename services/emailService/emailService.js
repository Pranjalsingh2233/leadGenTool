"use strict";

const nodemailer = require("nodemailer");
const emailConfig = require("../../config/emailConfig");
const logger = require("../../utils/logger");

/**
 * Sends a transactional email using Nodemailer.
 *
 * @param {string} to - Recipient email address
 * @param {string} subject - Email subject
 * @param {string} htmlContent - HTML formatted email body
 * @returns {Promise<Object>}
 */
const emailService = async (to, subject, htmlContent) => {
  try {
    // In test environment, skip real SMTP network calls
    if (process.env.NODE_ENV === "test") {
      return {
        success: true,
        mocked: true,
        messageId: "test-mock-id",
      };
    }

    if (!emailConfig.host || !emailConfig.auth?.user || !emailConfig.auth?.pass) {
      logger.warn(
        "Email skipped: SMTP credentials are not fully configured in .env."
      );
      return { success: false, skipped: true };
    }

    const transporter = nodemailer.createTransport(emailConfig);
    const mailOptions = {
      from: `"LeadGen Pro" <${emailConfig.auth.user}>`,
      to: to,
      subject: subject,
      html: htmlContent,
    };

    const info = await transporter.sendMail(mailOptions);
    logger.info(`Email sent successfully to ${to} [MessageId: ${info.messageId}]`);
    return {
      success: true,
      messageId: info.messageId,
      response: info.response,
    };
  } catch (error) {
    logger.error("Error sending email:", error);
    throw error;
  }
};

module.exports = emailService;
