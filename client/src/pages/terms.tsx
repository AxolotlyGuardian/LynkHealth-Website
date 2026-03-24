export default function Terms() {
  return (
    <div className="pt-20">
      {/* Hero Section */}
      <section className="py-20 bg-gradient-to-br from-slate-50 to-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h1 className="text-4xl lg:text-5xl font-bold text-foreground mb-6">Terms &amp; Conditions</h1>
            <p className="text-xl text-muted-foreground">
              Last updated: March 2025
            </p>
          </div>
        </div>
      </section>

      {/* Terms Content */}
      <section className="py-20 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="prose prose-lg max-w-none">

            {/* Introduction */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Agreement to Terms</h2>
              <p className="text-muted-foreground leading-relaxed">
                These Terms and Conditions ("Terms") constitute a legally binding agreement between you and Lynk Health ("we," "our," or "us") governing your access to and use of our website, platform, and care coordination services (collectively, the "Services"). By accessing or using our Services, you confirm that you have read, understood, and agree to be bound by these Terms.
              </p>
              <p className="text-muted-foreground leading-relaxed mt-4">
                If you do not agree with any part of these Terms, you may not access or use our Services. These Terms apply to all visitors, users, partner practices, and others who access or use the Services.
              </p>
            </div>

            {/* Description of Services */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Description of Services</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                Lynk Health provides nurse-led care coordination services to Medicare patients with chronic conditions, including:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-2 mb-4">
                <li>Chronic Care Management (CCM)</li>
                <li>Remote Patient Monitoring (RPM) and Remote Therapeutic Monitoring (RTM)</li>
                <li>Behavioral Health Integration (BHI)</li>
                <li>Advanced Primary Care Management (APCM)</li>
                <li>Transitional Care Management (TCM)</li>
              </ul>
              <p className="text-muted-foreground leading-relaxed">
                Lynk Health is not a licensed healthcare provider. Our Services are delivered in partnership with licensed medical professionals and are designed to support — not replace — the clinical judgment of treating physicians and care teams.
              </p>
            </div>

            {/* SMS and Communications */}
            <div className="mb-12 bg-healthcare-primary/5 rounded-lg p-6">
              <h2 className="text-2xl font-bold text-foreground mb-4">SMS and Electronic Communications</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                As part of our care coordination services, we may communicate with patients and authorized care team members via SMS text messages, phone calls, and electronic messages. By providing your phone number and consenting to receive communications, you agree to the following:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-2 mb-4">
                <li>You consent to receive SMS messages related to your care coordination, appointment reminders, health check-ins, and program updates.</li>
                <li>Message frequency may vary depending on your care program and clinical needs.</li>
                <li>Standard message and data rates may apply from your wireless carrier.</li>
                <li>To opt out of SMS messages at any time, reply <strong>STOP</strong> to any message you receive from us. You will receive a one-time confirmation and no further messages will be sent.</li>
                <li>To request help or more information, reply <strong>HELP</strong> to any message or contact us at the information below.</li>
                <li>Opting out of SMS will not affect your enrollment in or access to care coordination services.</li>
              </ul>
              <p className="text-muted-foreground leading-relaxed text-sm">
                SMS communications from Lynk Health are for care coordination purposes only. We do not use SMS for marketing or promotional messages without your explicit consent.
              </p>
            </div>

            {/* Eligibility */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Eligibility</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                To use our Services, you must:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-2">
                <li>Be at least 18 years of age, or access the Services under the supervision of a parent or guardian</li>
                <li>Have a valid Medicare or qualifying insurance enrollment (for patient services)</li>
                <li>Be an authorized representative of a participating healthcare practice (for partner access)</li>
                <li>Provide accurate and complete information when creating an account or enrolling in services</li>
              </ul>
            </div>

            {/* HIPAA and Privacy */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">HIPAA and Protected Health Information</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                Our Services involve the handling of Protected Health Information (PHI) as defined by the Health Insurance Portability and Accountability Act (HIPAA). By using our Services:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-2 mb-4">
                <li>You authorize Lynk Health to access, use, and disclose PHI as necessary to provide care coordination services.</li>
                <li>All PHI is handled in strict compliance with HIPAA and our Business Associate Agreements with covered entities.</li>
                <li>We implement administrative, physical, and technical safeguards to protect your health information.</li>
              </ul>
              <p className="text-muted-foreground leading-relaxed">
                Our full Privacy Policy is available at <a href="/privacy" className="text-healthcare-primary underline">lynkhealth.com/privacy</a> and describes in detail how we collect, use, and protect your information.
              </p>
            </div>

            {/* Partner Practice Obligations */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Partner Practice Obligations</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                Healthcare practices that partner with Lynk Health agree to:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-2">
                <li>Obtain appropriate patient consent prior to enrolling patients in care coordination programs</li>
                <li>Ensure supervising physicians maintain oversight of care coordination activities</li>
                <li>Provide accurate patient demographic and clinical information as required for program delivery</li>
                <li>Execute a valid Business Associate Agreement (BAA) with Lynk Health before sharing any PHI</li>
                <li>Comply with all applicable CMS billing and documentation requirements for programs billed under their NPI</li>
                <li>Notify Lynk Health promptly of any patient disenrollments, status changes, or concerns</li>
              </ul>
            </div>

            {/* Billing and Payments */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Billing and Payments</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                Services are billed based on the terms outlined in your individual service agreement with Lynk Health. General terms include:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-2">
                <li>Monthly invoices are generated based on documented care coordination time and CMS-qualifying activities</li>
                <li>Payment terms are specified in your service contract and are typically net 30 from invoice date</li>
                <li>Lynk Health reserves the right to suspend services for accounts with overdue balances</li>
                <li>All fees are subject to change with reasonable advance notice</li>
              </ul>
            </div>

            {/* Intellectual Property */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Intellectual Property</h2>
              <p className="text-muted-foreground leading-relaxed">
                All content, features, functionality, software, and materials available through our Services — including but not limited to the platform, care plan templates, workflows, and documentation — are and remain the exclusive property of Lynk Health and its licensors. You may not copy, reproduce, distribute, modify, or create derivative works without our express written permission.
              </p>
            </div>

            {/* Limitation of Liability */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Limitation of Liability</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                To the fullest extent permitted by law:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-2">
                <li>Lynk Health is not liable for any clinical decisions made by treating physicians or care teams based on information provided through our Services.</li>
                <li>Our Services are a support tool for care coordination and do not constitute medical advice, diagnosis, or treatment.</li>
                <li>In no event shall Lynk Health be liable for indirect, incidental, special, consequential, or punitive damages arising from your use of the Services.</li>
                <li>Our total liability to you for any claim shall not exceed the amounts paid by you to Lynk Health in the three months preceding the claim.</li>
              </ul>
            </div>

            {/* Termination */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Termination</h2>
              <p className="text-muted-foreground leading-relaxed">
                Either party may terminate the service relationship in accordance with the terms of the executed service agreement. Lynk Health reserves the right to suspend or terminate access to the platform for violations of these Terms, non-payment, or conduct that endangers patient safety or data security. Upon termination, provisions relating to HIPAA obligations, intellectual property, and limitation of liability survive.
              </p>
            </div>

            {/* Governing Law */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Governing Law</h2>
              <p className="text-muted-foreground leading-relaxed">
                These Terms are governed by and construed in accordance with the laws of the United States and the state in which Lynk Health is incorporated, without regard to conflict of law principles. Any disputes arising under these Terms shall be resolved through binding arbitration or in the applicable courts of competent jurisdiction.
              </p>
            </div>

            {/* Changes to Terms */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-foreground mb-4">Changes to These Terms</h2>
              <p className="text-muted-foreground leading-relaxed">
                We reserve the right to update or modify these Terms at any time. Material changes will be communicated with reasonable advance notice via the platform or email. Your continued use of the Services after changes take effect constitutes acceptance of the revised Terms.
              </p>
            </div>

            {/* Contact */}
            <div className="mb-12 bg-slate-50 rounded-lg p-6">
              <h2 className="text-2xl font-bold text-foreground mb-4">Contact Us</h2>
              <p className="text-muted-foreground leading-relaxed mb-4">
                If you have questions about these Terms and Conditions or our SMS communications program, please contact us:
              </p>
              <div className="space-y-2 text-muted-foreground">
                <p><strong>Lynk Health</strong></p>
                <p>Email: <a href="mailto:info@lynkhealth.com" className="text-healthcare-primary underline">info@lynkhealth.com</a></p>
                <p>Phone: (601) 821-1367</p>
                <p>Website: <a href="https://www.lynkhealth.com" className="text-healthcare-primary underline">www.lynkhealth.com</a></p>
              </div>
            </div>

            {/* Disclaimer */}
            <div className="border-t border-gray-200 pt-8">
              <p className="text-sm text-muted-foreground italic">
                <strong>Disclaimer:</strong> These Terms and Conditions are a working document and should be reviewed by legal counsel to ensure full compliance with applicable federal and state laws, CMS regulations, and HIPAA requirements. Lynk Health is not a healthcare provider.
              </p>
            </div>

          </div>
        </div>
      </section>
    </div>
  );
}
