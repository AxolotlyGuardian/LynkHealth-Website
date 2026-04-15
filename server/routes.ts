import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertContactInquirySchema, insertNightCoverageInquirySchema, insertWoundCareReferralSchema } from "@shared/schema";
import { z } from "zod";
// @ts-ignore - No type definitions available for this package
import mailchimp from "@mailchimp/mailchimp_marketing";
import sgMail from "@sendgrid/mail";
import { registerAdminRoutes, seedAdminUsers, seedBillingCodes, seedTeamDirectory } from "./admin-routes";
import { registerClinicalRoutes } from "./clinical-routes";
import { registerPortalRoutes } from "./portal-routes";
import { registerReportsRoutes } from "./reports-routes";
import { registerMfaRoutes } from "./mfa";
import { registerVoiceRoutes } from "./voice-routes";
import { registerMessagingRoutes } from "./messaging-routes";
import { writeAuditLog, AuditAction, getClientIp } from "./audit";
import { registerClinicProfileRoutes } from "./clinic-profile-routes";

// Refactored Modular Routes
import { registerAdminBillingRoutes } from "./routes/admin-billing";
import { registerAdminPatientRoutes } from "./routes/admin-patients";
import { registerAdminAmbientRoutes } from "./routes/admin-ambient";
import { registerAdminAnalyticsRoutes } from "./routes/admin-analytics";
import { registerClinicalPatientRoutes } from "./routes/clinical-patients";
import { registerClinicalCareRoutes } from "./routes/clinical-care";
import { registerClinicalAnalyticsRoutes } from "./routes/clinical-analytics";
import { registerClinicalCommunicationRoutes } from "./routes/clinical-communications";
import { registerClinicalIntegrationRoutes } from "./routes/clinical-integrations";

// Initialize Mailchimp
mailchimp.setConfig({
  apiKey: process.env.MAILCHIMP_API_KEY,
  server: process.env.MAILCHIMP_SERVER_PREFIX,
});

// Initialize SendGrid
if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
  console.log("SendGrid initialized for email notifications");
} else {
  console.warn("SENDGRID_API_KEY not set - email notifications will be disabled");
}

const NOTIFICATION_EMAIL = "info@lynkhealthcare.com";
const FROM_EMAIL = "info@lynkhealthcare.com";

async function sendContactNotificationEmail(data: {
  type: string;
  subject: string;
  htmlContent: string;
  replyTo?: string;
}) {
  if (!process.env.SENDGRID_API_KEY) {
    console.warn("SendGrid not configured - skipping email notification");
    return;
  }
  try {
    await sgMail.send({
      to: NOTIFICATION_EMAIL,
      from: { email: FROM_EMAIL, name: "Lynk Health Website" },
      replyTo: data.replyTo || undefined,
      subject: data.subject,
      html: data.htmlContent,
    });
    console.log(`[SendGrid] ${data.type} notification email sent to ${NOTIFICATION_EMAIL}`);
  } catch (error: any) {
    console.error(`[SendGrid] Failed to send ${data.type} notification:`, error?.response?.body || error.message);
  }
}

async function addToMailchimp(email: string, firstName: string, lastName: string, organizationType: string) {
  try {
    const response = await mailchimp.lists.addListMember(process.env.MAILCHIMP_AUDIENCE_ID!, {
      email_address: email,
      status: "subscribed",
      merge_fields: {
        FNAME: firstName,
        LNAME: lastName,
        ORGTYPE: organizationType
      },
      tags: ["Website Contact Form"]
    });
    console.log("Successfully added to Mailchimp:", email.replace(/^(.{2}).*@/, "$1***@"));
    return response;
  } catch (error: any) {
    // If user already exists, try to update their info
    if (error.response?.body?.title === "Member Exists") {
      try {
        const updateResponse = await mailchimp.lists.updateListMember(
          process.env.MAILCHIMP_AUDIENCE_ID!,
          email,
          {
            merge_fields: {
              FNAME: firstName,
              LNAME: lastName,
              ORGTYPE: organizationType
            },
            tags: ["Website Contact Form"]
          }
        );
        console.log("Updated existing Mailchimp subscriber:", email.replace(/^(.{2}).*@/, "$1***@"));
        return updateResponse;
      } catch (updateError) {
        console.error("Error updating Mailchimp subscriber:", updateError);
      }
    } else {
      console.error("Error adding to Mailchimp:", error.response?.body || error.message);
    }
  }
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Health check endpoint
  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || "1.0.0",
      environment: process.env.NODE_ENV || "development",
    });
  });

  // Contact form submission endpoint
  app.post("/api/contact", async (req, res) => {
    try {
      const validatedData = insertContactInquirySchema.parse(req.body);
      const inquiry = await storage.createContactInquiry(validatedData);

      writeAuditLog({
        action: AuditAction.PII_CREATE,
        resourceType: "contact_inquiry",
        resourceId: String(inquiry.id),
        ipAddress: getClientIp(req),
        userAgent: (req.headers["user-agent"] || "").substring(0, 500),
        outcome: "success",
        phiAccessed: false,
      }).catch(() => {});
      
      try {
        await addToMailchimp(
          validatedData.email,
          validatedData.firstName,
          validatedData.lastName,
          validatedData.organizationType
        );
      } catch (mailchimpError) {
        console.error("Mailchimp integration failed, but contact form succeeded:", mailchimpError);
      }

      sendContactNotificationEmail({
        type: "Contact Inquiry",
        subject: `New Contact Inquiry from ${validatedData.firstName} ${validatedData.lastName}`,
        replyTo: validatedData.email,
        htmlContent: `
          <h2>New Contact Form Submission</h2>
          <table style="border-collapse: collapse; width: 100%; max-width: 600px;">
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Name</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.firstName} ${validatedData.lastName}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Email</td><td style="padding: 8px; border: 1px solid #ddd;"><a href="mailto:${validatedData.email}">${validatedData.email}</a></td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Phone</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.phone || "Not provided"}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Organization Type</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.organizationType}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Message</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.message || "No message provided"}</td></tr>
          </table>
          <p style="color: #666; font-size: 12px; margin-top: 20px;">This message was sent from the Lynk Health website contact form.</p>
        `,
      }).catch(() => {});
      
      res.json({ 
        success: true, 
        message: "Thank you for your inquiry! We will contact you within 24 hours.",
        id: inquiry.id 
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ success: false, message: "Please check your form data and try again.", errors: error.errors });
      } else {
        console.error("Contact form error:", error);
        res.status(500).json({ success: false, message: "We're experiencing technical difficulties. Please try again later or call us directly." });
      }
    }
  });

  // Night coverage inquiry submission endpoint
  app.post("/api/contact-night-coverage", async (req, res) => {
    try {
      const validatedData = insertNightCoverageInquirySchema.parse(req.body);
      const inquiry = await storage.createNightCoverageInquiry(validatedData);

      writeAuditLog({
        action: AuditAction.PII_CREATE,
        resourceType: "night_coverage_inquiry",
        resourceId: String(inquiry.id),
        ipAddress: getClientIp(req),
        userAgent: (req.headers["user-agent"] || "").substring(0, 500),
        outcome: "success",
        phiAccessed: false,
      }).catch(() => {});
      
      sendContactNotificationEmail({
        type: "Night Coverage Inquiry",
        subject: `New Overnight On-Call Inquiry from ${validatedData.organizationName}`,
        replyTo: validatedData.email,
        htmlContent: `
          <h2>New Overnight On-Call Coverage Inquiry</h2>
          <table style="border-collapse: collapse; width: 100%; max-width: 600px;">
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Organization</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.organizationName}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Contact Name</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.contactName}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Role</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.role}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Email</td><td style="padding: 8px; border: 1px solid #ddd;"><a href="mailto:${validatedData.email}">${validatedData.email}</a></td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Phone</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.phone || "Not provided"}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Care Setting</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.careSetting}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Expected Volume</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.expectedVolume}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Message</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.message || "No message provided"}</td></tr>
          </table>
          <p style="color: #666; font-size: 12px; margin-top: 20px;">This message was sent from the Lynk Health website overnight on-call form.</p>
        `,
      }).catch(() => {});

      res.json({ 
        success: true, 
        message: "Thank you for your night coverage inquiry! We will contact you within 1 business day.",
        id: inquiry.id 
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ success: false, message: "Please check your form data and try again.", errors: error.errors });
      } else {
        console.error("Night coverage form error:", error);
        res.status(500).json({ success: false, message: "We're experiencing technical difficulties. Please try again later or contact us directly at hello@lynk.health" });
      }
    }
  });

  // Wound care referral submission endpoint
  app.post("/api/referrals/wound-care", async (req, res) => {
    try {
      const validatedData = insertWoundCareReferralSchema.parse(req.body);
      const referral = await storage.createWoundCareReferral(validatedData);

      writeAuditLog({
        action: AuditAction.PHI_CREATE,
        resourceType: "wound_care_referral",
        resourceId: String(referral.id),
        ipAddress: getClientIp(req),
        userAgent: (req.headers["user-agent"] || "").substring(0, 500),
        outcome: "success",
        phiAccessed: true,
      }).catch(() => {});
      
      sendContactNotificationEmail({
        type: "Wound Care Referral",
        subject: `New Wound Care Referral from ${validatedData.providerName}`,
        replyTo: validatedData.email,
        htmlContent: `
          <h2>New Wound Care Referral Received</h2>
          <table style="border-collapse: collapse; width: 100%; max-width: 600px;">
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Provider Name</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.providerName}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Organization</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.organization}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Role</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.role || "Not specified"}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Email</td><td style="padding: 8px; border: 1px solid #ddd;"><a href="mailto:${validatedData.email}">${validatedData.email}</a></td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Phone</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.phone || "Not provided"}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Care Setting</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.careSetting}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Urgency</td><td style="padding: 8px; border: 1px solid #ddd;">${validatedData.urgency}</td></tr>
          </table>
          <p style="color: #999; font-size: 11px; margin-top: 20px;">Patient details are available in the Lynk Health admin dashboard for HIPAA compliance. Please log in to view the full referral.</p>
        `,
      }).catch(() => {});

      res.json({ 
        success: true, 
        message: "Thank you for your referral! We will contact you within 1 business day to coordinate the patient's wound care pathway.",
        id: referral.id 
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ success: false, message: "Please check your form data and try again.", errors: error.errors });
      } else {
        console.error("Wound care referral form error:", error);
        res.status(500).json({ success: false, message: "We're experiencing technical difficulties. Please try again later or contact us directly at hello@lynk.health" });
      }
    }
  });

  // Register Core Routes (Monoliths - to be phased out)
  await registerAdminRoutes(app);
  registerClinicalRoutes(app);

  // Register Refactored Modular Routes
  registerAdminBillingRoutes(app);
  registerAdminPatientRoutes(app);
  registerAdminAmbientRoutes(app);
  registerAdminAnalyticsRoutes(app);
  registerClinicalPatientRoutes(app);
  registerClinicalCareRoutes(app);
  registerClinicalAnalyticsRoutes(app);
  registerClinicalCommunicationRoutes(app);
  registerClinicalIntegrationRoutes(app);

  // Register Other Feature Routes
  registerClinicProfileRoutes(app);
  registerPortalRoutes(app);
  registerReportsRoutes(app);
  registerMfaRoutes(app);
  registerVoiceRoutes(app);
  registerMessagingRoutes(app);

  // Seed Data
  await seedAdminUsers();
  await seedBillingCodes();
  await seedTeamDirectory();

  const httpServer = createServer(app);
  return httpServer;
}
