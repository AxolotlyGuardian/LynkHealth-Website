-- Production Database Export - Lynk Health
-- Exported: 2026-02-17

-- Table: contact_inquiries
CREATE TABLE IF NOT EXISTS contact_inquiries (
  id SERIAL PRIMARY KEY,
  first_name TEXT,
  last_name TEXT,
  email TEXT,
  phone TEXT,
  organization_type TEXT,
  message TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO contact_inquiries (id, first_name, last_name, email, phone, organization_type, message, created_at) VALUES
(1, 'Brenda Cruz', 'Brenda Cruz', 'b.cruz@virtualhelppartner.com', '9093130741', 'other', '9093130741', '2025-09-16 20:01:10.526821'),
(2, 'Vikram', 'Kaul', 'vikram@completehomecarepa.com', '9178470810', 'other', 'We are a regional provider of non-skilled home care services and would like to offer CCM to our patient population', '2025-09-20 08:29:17.15935'),
(3, 'Brad', 'Olivares', 'Brad.Olivares@Professionalbusinessprofile.com', '8149805065', 'other', 'Wikipedia is considered to be the World''s most significant tool for reference material...', '2025-10-03 20:02:43.602017'),
(4, 'Brad', 'Olivares', 'Brad.Olivares@Professionalbusinessprofile.com', '8149805065', 'health-system', 'Wikipedia is considered to be the World''s most significant tool for reference material...', '2025-10-03 20:06:24.017137'),
(5, 'Anna Scott', 'Anna Scott', 'a.scott@trustedsupportteam.com', '7252262416', 'other', '7252262416', '2025-10-07 01:35:17.688445'),
(6, 'Jordan', 'Gilbert', 'jordan@webdesignsinnovative.com', '8149805065', 'other', 'Web design services inquiry', '2025-10-14 14:05:38.462902'),
(7, 'Violet Moore', 'Violet Moore', 'violetmoor@thevirtualsalesgroup.com', '7252262416', 'other', '7252262416', '2025-10-31 19:07:25.333196'),
(8, 'Jordan', 'Gilbert', 'jordan@webdesignsinnovative.com', '8149805065', 'other', 'Web design services inquiry', '2025-11-07 09:41:12.469118'),
(9, 'Tara', 'Williams', 'tarawilliams3911@gmail.com', '5712007758', 'clinic', 'Google Maps optimization inquiry', '2025-11-28 06:11:58.981627'),
(10, 'Tara', 'Williams', 'tarawilliams3911@gmail.com', '5712007758', 'fqhc', 'Google Maps optimization inquiry', '2025-11-28 06:12:13.74364'),
(11, 'Beverly Baker', 'Beverly Baker', 'beverlybake@superstarvas.com', '9093102440', 'other', '9093102440', '2025-12-17 21:20:49.5329'),
(12, 'Kate', 'Waxman', 'Katewaxman@theprofessionalpage.com', '8149805065', 'other', 'Wikipedia page creation inquiry', '2025-12-27 08:50:13.797125'),
(13, 'Ashley Wilson', 'Ashley Wilson', 'ashley@smartassistanthub.com', '7252251465', 'other', '7252251465', '2026-01-03 15:15:02.718008'),
(14, 'Jessica', 'Snyder', 'Partners@hrmedicalfinancing.com', '8432121094', 'fqhc', 'Patient financing program inquiry', '2026-02-05 21:13:47.927653'),
(15, 'Chloe Turner', 'Chloe Turner', 'chloe.vas4hire@gmail.com', '3035021331', 'other', '3035021331', '2026-02-07 00:24:05.895757');

SELECT setval('contact_inquiries_id_seq', 15, true);
