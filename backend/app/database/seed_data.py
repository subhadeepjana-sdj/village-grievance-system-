import os
import json
import datetime
import logging
from sqlalchemy.orm import Session
from app.database.session import SessionLocal, engine, Base
from app.models import (
    User, UserRole, Village, Department,
    Complaint, ComplaintStatus, ComplaintPriority, ComplaintStatusHistory,
    Document, AIQuery, AIResponse, Evidence, VerificationResult, ResearchMetric,
    SLAPolicy, Officer, AppellateAuthority, RoutingRule, EscalationRule,
    FAQ, PublicContact, EligibilityRule,
)
from app.utils.security import get_password_hash
from app.services.document_parser import document_parser_service
from app.database.mongodb import mongodb_service

logger = logging.getLogger("uvicorn.error")

def seed_database(include_demo_data: bool = True):
    Base.metadata.create_all(bind=engine)
    db: Session = SessionLocal()

    try:
        # 1. Create Village
        village = db.query(Village).filter(Village.name == "Gram Panchayat Chandanpur").first()
        if not village:
            village = Village(
                name="Gram Panchayat Chandanpur",
                district="South 24 Parganas",
                state="West Bengal",
                pincode="743368"
            )
            db.add(village)
            db.commit()
            db.refresh(village)
            logger.info("Seeded Gram Panchayat Chandanpur village.")

        # 2. Create Departments
        depts_data = [
            {"name": "Village Water Department", "description": "Handles drinking water supply, pipeline leaks, tube wells.", "contact": "+91 98765 11111"},
            {"name": "Roads & Infrastructure", "description": "Manages village roads, streetlights, drainage systems.", "contact": "+91 98765 22222"},
            {"name": "Sanitation & Waste Management", "description": "Manages waste collection, public toilets, cleanliness.", "contact": "+91 98765 33333"},
            {"name": "Electricity & Power", "description": "Manages transformer repairs, power cuts, village electrical lines.", "contact": "+91 98765 44444"},
            {"name": "Public Health & Schemes", "description": "Oversees health centers, housing schemes, welfare benefits.", "contact": "+91 98765 55555"}
        ]

        dept_objs = {}
        for d in depts_data:
            existing = db.query(Department).filter(Department.name == d["name"]).first()
            if not existing:
                existing = Department(name=d["name"], description=d["description"], contact_information=d["contact"])
                db.add(existing)
                db.commit()
                db.refresh(existing)
            dept_objs[d["name"]] = existing
        logger.info("Seeded village departments.")

        # 3. Create Users
        pass_hash = get_password_hash("Password123!")
        users_data = [
            {"name": "Rajesh Kumar", "email": "citizen@village.gov.in", "role": UserRole.CITIZEN, "phone": "+91 98000 00001", "dept": None},
            {"name": "Panchayat Staff Anjali", "email": "staff@village.gov.in", "role": UserRole.PANCHAYAT_STAFF, "phone": "+91 98000 00002", "dept": None},
            {"name": "Water Dept Officer Vikram", "email": "official@water.gov.in", "role": UserRole.DEPARTMENT_OFFICIAL, "phone": "+91 98000 00003", "dept": dept_objs["Village Water Department"].id},
            {"name": "System Administrator", "email": "admin@village.gov.in", "role": UserRole.ADMIN, "phone": "+91 98000 00004", "dept": None},
            {"name": "Dr. Sunita Sharma", "email": "researcher@village.gov.in", "role": UserRole.RESEARCHER, "phone": "+91 98000 00005", "dept": None},
            {"name": "Appellate Officer Priya Nair", "email": "appellate@village.gov.in", "role": UserRole.APPELLATE_OFFICER, "phone": "+91 98000 00006", "dept": None},
        ]

        user_objs = {}
        for u in users_data:
            existing = db.query(User).filter(User.email == u["email"]).first()
            if not existing:
                existing = User(
                    name=u["name"],
                    email=u["email"],
                    password_hash=pass_hash,
                    role=u["role"],
                    phone=u["phone"],
                    village_id=village.id,
                    department_id=u["dept"]
                )
                db.add(existing)
                db.commit()
                db.refresh(existing)
            user_objs[u["email"]] = existing
            mongodb_service.upsert_user({
                "user_id": existing.id,
                "name": existing.name,
                "phone": existing.phone,
                "email": existing.email,
                "password_hash": existing.password_hash,
                "role": existing.role.value,
                "village_id": existing.village_id,
                "department_id": existing.department_id,
            })
        logger.info("Seeded default users (Citizen, Staff, Official, Appellate, Admin, Researcher).")

        # Seed default configurable SLA Policies per grievance category
        default_slas = [
            {"category": "Water Supply", "sla_hours": 24, "cooldown": 6, "max_rem": 5},
            {"category": "Electricity", "sla_hours": 24, "cooldown": 6, "max_rem": 5},
            {"category": "Sanitation", "sla_hours": 36, "cooldown": 12, "max_rem": 5},
            {"category": "Roads & Works", "sla_hours": 72, "cooldown": 12, "max_rem": 5},
            {"category": "Public Health & Clinics", "sla_hours": 24, "cooldown": 6, "max_rem": 5},
            {"category": "Default", "sla_hours": 48, "cooldown": 12, "max_rem": 5},
        ]
        for sp in default_slas:
            if not db.query(SLAPolicy).filter(SLAPolicy.category == sp["category"]).first():
                db.add(
                    SLAPolicy(
                        category=sp["category"],
                        sla_hours=sp["sla_hours"],
                        reminder_cooldown_hours=sp["cooldown"],
                        max_reminders=sp["max_rem"],
                    )
                )
        db.commit()

        # Seed Officer Directory entries for default staff/official/appellate accounts
        officer_seeds = [
            {
                "email": "staff@village.gov.in",
                "name": "Panchayat Staff Anjali",
                "designation": "Nodal Grievance Coordinator (Gram Panchayat)",
                "responsibilities": "Initial triage, walk-in helpdesk, and ward coordination across Gram Panchayat.",
                "jurisdiction": "All Gram Panchayat Chandanpur Wards",
                "is_nodal": True,
                "dept_id": None,
            },
            {
                "email": "official@water.gov.in",
                "name": "Water Dept Officer Vikram",
                "designation": "Nodal Junior Engineer (Water Supply)",
                "responsibilities": "Drinking water supply inspection, handpump/pipeline repair, and ATR filing.",
                "jurisdiction": "Gram Panchayat Chandanpur",
                "is_nodal": True,
                "dept_id": dept_objs["Village Water Department"].id,
            },
            {
                "email": "appellate@village.gov.in",
                "name": "Appellate Officer Priya Nair",
                "designation": "First Appellate Authority (Gram Panchayat)",
                "responsibilities": "Independent review of citizen appeals and audit of departmental ATR closures.",
                "jurisdiction": "All Departments (Gram Panchayat Chandanpur)",
                "is_nodal": False,
                "dept_id": None,
            },
        ]
        seeded_officers = {}
        for osd in officer_seeds:
            linked_u = user_objs.get(osd["email"])
            existing_off = db.query(Officer).filter(Officer.email == osd["email"]).first()
            if not existing_off:
                existing_off = Officer(
                    user_id=linked_u.id if linked_u else None,
                    department_id=osd["dept_id"],
                    village_id=village.id,
                    name=osd["name"],
                    designation=osd["designation"],
                    responsibilities=osd["responsibilities"],
                    jurisdiction=osd["jurisdiction"],
                    phone=linked_u.phone if linked_u else None,
                    email=osd["email"],
                    is_nodal_officer=osd["is_nodal"],
                    is_active=True,
                )
                db.add(existing_off)
                db.commit()
                db.refresh(existing_off)
            seeded_officers[osd["email"]] = existing_off

        appellate_off = seeded_officers.get("appellate@village.gov.in")
        if appellate_off and not db.query(AppellateAuthority).filter(AppellateAuthority.officer_id == appellate_off.id).first():
            admin_u = user_objs.get("admin@village.gov.in")
            db.add(
                AppellateAuthority(
                    officer_id=appellate_off.id,
                    department_id=None,
                    authority_level=1,
                    jurisdiction="All Gram Panchayat Chandanpur Departments",
                    is_active=True,
                    designated_by_id=admin_u.id if admin_u else None,
                )
            )
            db.commit()

        # Seed default configurable Routing Rules (category + keywords -> department & nodal officer)
        routing_seeds = [
            {
                "name": "Water Supply & Handpumps",
                "category": "Water Supply",
                "keywords": ["water", "handpump", "pipeline", "tap", "leak", "contamination", "drinking"],
                "dept": dept_objs["Village Water Department"].id,
                "off": seeded_officers.get("official@water.gov.in"),
                "weight": 50,
            },
            {
                "name": "Roads, Culverts & Drainage",
                "category": "Roads",
                "keywords": ["road", "pothole", "bridge", "street", "drainage", "culvert"],
                "dept": dept_objs["Roads & Infrastructure"].id,
                "off": None,
                "weight": 40,
            },
            {
                "name": "Sanitation & Waste Collection",
                "category": "Sanitation",
                "keywords": ["garbage", "toilet", "waste", "sanitation", "cleaning", "sewer"],
                "dept": dept_objs["Sanitation & Waste Management"].id,
                "off": None,
                "weight": 40,
            },
            {
                "name": "Electricity & Transformers",
                "category": "Electricity",
                "keywords": ["power", "electricity", "transformer", "wire", "outage", "pole"],
                "dept": dept_objs["Electricity & Power"].id,
                "off": None,
                "weight": 40,
            },
            {
                "name": "Public Health & Welfare Schemes",
                "category": "Public Health",
                "keywords": ["clinic", "health", "ration", "pension", "housing", "scheme"],
                "dept": dept_objs["Public Health & Schemes"].id,
                "off": None,
                "weight": 35,
            },
        ]
        for rs in routing_seeds:
            if not db.query(RoutingRule).filter(RoutingRule.name == rs["name"]).first():
                db.add(
                    RoutingRule(
                        name=rs["name"],
                        category=rs["category"],
                        keywords_json=json.dumps(rs["keywords"]),
                        target_department_id=rs["dept"],
                        target_officer_id=rs["off"].id if rs["off"] else None,
                        priority_weight=rs["weight"],
                        is_active=True,
                    )
                )

        # Seed multi-tier Escalation Rules
        esc_seeds = [
            {"name": "Level 1 — Department Nodal Escalation", "category": "Default", "level": 1, "hours": 12, "role": "DEPARTMENT_OFFICIAL", "notify": False},
            {"name": "Level 2 — Gram Panchayat Admin Escalation", "category": "Default", "level": 2, "hours": 36, "role": "ADMIN", "notify": True},
            {"name": "Level 3 — Appellate Supervisory Alert", "category": "Default", "level": 3, "hours": 72, "role": "APPELLATE_OFFICER", "notify": True},
        ]
        for es in esc_seeds:
            if not db.query(EscalationRule).filter(EscalationRule.name == es["name"]).first():
                db.add(
                    EscalationRule(
                        name=es["name"],
                        category=es["category"],
                        level=es["level"],
                        trigger_after_hours=es["hours"],
                        target_role=es["role"],
                        notify_citizen=es["notify"],
                        is_active=True,
                    )
                )
        db.commit()

        # 3c. Seed Public Help Center Reference Content (FAQs, Official Contacts, Eligibility Guides — zero dummy complaints)
        faqs_seed = [
            {
                "category": "Grievance Filing",
                "sort_order": 1,
                "question_en": "How do I submit a village grievance and track its status?",
                "question_hi": "मैं गाँव की शिकायत कैसे दर्ज करूँ और उसकी स्थिति कैसे देखूँ?",
                "question_or": "ମୁଁ କିପରି ଗ୍ରାମ ଅଭିଯୋଗ ଦାଖଲ କରିବି ଏବଂ ଏହାର ସ୍ଥିତି ଟ୍ରାକ୍ କରିବି?",
                "answer_en": "Sign in to the Citizen Portal, fill in the complaint category, ward location, and clear description, and submit. You receive a GRV tracking number immediately and can follow live progress, clarification requests, ATR reports, and appeals under Track Grievance.",
                "answer_hi": "नागरिक पोर्टल में लॉग इन करें, शिकायत श्रेणी, वार्ड और विवरण भरकर जमा करें। आपको तुरंत GRV नंबर मिलेगा जिससे आप प्रगति, स्पष्टीकरण, ATR और अपील देख सकते हैं।",
                "answer_or": "ନାଗରିକ ପୋର୍ଟାଲରେ ଲଗ୍ ଇନ୍ କରି ବର୍ଗ, ୱାର୍ଡ ଓ ବିବରଣୀ ଦେଇ ଦାଖଲ କରନ୍ତୁ। ଆପଣ ତୁରନ୍ତ GRV ନମ୍ବର ପାଇବେ ଏବଂ ସ୍ଥିତି ଓ ATR ଦେଖିପାରିବେ।",
            },
            {
                "category": "SLA & Escalation",
                "sort_order": 2,
                "question_en": "What happens if an officer does not resolve my complaint on time?",
                "question_hi": "यदि अधिकारी समय पर शिकायत का समाधान नहीं करते हैं तो क्या होता है?",
                "question_or": "ଯଦି ଅଧିକାରୀ ସମୟସୀମା ଭିତରେ ଅଭିଯୋଗ ସମାଧାନ ନକରନ୍ତି ତେବେ କଣ ହେବ?",
                "answer_en": "Each category carries a Citizen Charter SLA deadline. You can send an official Reminder from the complaint page, and overdue cases automatically escalate through Tier 1 Nodal Officer, Tier 2 Block Authority, and Tier 3 Apex Administration.",
                "answer_hi": "प्रत्येक श्रेणी के लिए सिटीजन चार्टर SLA समय-सीमा तय है। आप रिमाइंडर भेज सकते हैं और देरी होने पर मामला स्वतः टियर-1, टियर-2 व टियर-3 स्तर पर एस्केलेट हो जाता है।",
                "answer_or": "ପ୍ରତ୍ୟେକ ବିଭାଗ ପାଇଁ SLA ସମୟସୀମା ରହିଛି। ଆପଣ ରିମାଇଣ୍ଡର ପଠାଇପାରିବେ ଏବଂ ବିଳମ୍ବ ହେଲେ ମାମଲା ସ୍ୱୟଂଚାଳିତ ଭାବେ ଉଚ୍ଚ ଅଧିକାରୀଙ୍କ ନିକଟକୁ ଯାଏ।",
            },
            {
                "category": "Appeals & Review",
                "sort_order": 3,
                "question_en": "Can I appeal if my grievance was closed with an unsatisfactory Action Taken Report?",
                "question_hi": "यदि मैं कार्यवाही रिपोर्ट (ATR) से संतुष्ट नहीं हूँ तो क्या अपील कर सकता हूँ?",
                "question_or": "ଯଦି ମୁଁ ATR ସମାଧାନରେ ଅସନ୍ତୁଷ୍ଟ ହୁଏ ତେବେ ଅପିଲ୍ କରିପାରିବି କି?",
                "answer_en": "Yes. Open the resolved, closed, or rejected complaint and use the Appeals tab. Appeals are reviewed by an independent Appellate Authority with conflict-of-interest checks preventing self-review.",
                "answer_hi": "हाँ। निस्तारित, बंद या अस्वीकृत शिकायत के अपील टैब से अपील दर्ज करें। स्वतंत्र अपीलीय प्राधिकारी (हित-टकराव जांच सहित) इसकी समीक्षा करते हैं।",
                "answer_or": "ହଁ। ସମାଧାନ କିମ୍ବା ଖାରଜ ହୋଇଥିବା ଅଭିଯୋଗର ଅପିଲ୍ ଟ୍ୟାବ୍ ମାଧ୍ୟମରେ ସ୍ୱତନ୍ତ୍ର ଅପିଲ୍ କର୍ତ୍ତୃପକ୍ଷଙ୍କ ନିକଟରେ ଅପିଲ୍ କରିପାରିବେ।",
            },
        ]
        for fq in faqs_seed:
            if not db.query(FAQ).filter(FAQ.question_en == fq["question_en"]).first():
                db.add(FAQ(**fq, is_active=True))

        contacts_seed = [
            {
                "office_name": "Gram Panchayat Citizen Facilitation Centre",
                "role_title": "Frontline Grievance Help Desk",
                "phone": "+91 98765 00100",
                "email": "helpdesk@village.gov.in",
                "office_hours": "Mon–Sat, 9:30 AM – 5:30 PM",
                "address": "Panchayat Bhavan Ground Floor, Chandanpur",
                "escalation_level": 1,
            },
            {
                "office_name": "Drinking Water & Sanitation Control Room",
                "role_title": "Nodal Facilitation Desk",
                "department_id": dept_objs["Village Water Department"].id,
                "phone": "+91 98765 11111",
                "email": "water.desk@village.gov.in",
                "office_hours": "Daily, 7:00 AM – 8:00 PM",
                "address": "Water Works Compound, Ward 02, Chandanpur",
                "escalation_level": 1,
            },
            {
                "office_name": "Block Appellate Grievance Authority",
                "role_title": "Second-Tier Review Office",
                "phone": "+91 98765 99000",
                "email": "appellate@village.gov.in",
                "office_hours": "Mon–Fri, 10:00 AM – 5:00 PM",
                "address": "Block Development Office, Room 12",
                "escalation_level": 2,
            },
        ]
        for cs_row in contacts_seed:
            if not db.query(PublicContact).filter(PublicContact.office_name == cs_row["office_name"]).first():
                db.add(PublicContact(**cs_row, is_active=True))

        eligibility_seed = [
            {
                "is_eligible": True,
                "sort_order": 1,
                "title_en": "Drinking Water, Tube Wells & Pipeline Leaks",
                "title_hi": "पेयजल आपूर्ति, हैंडपंप और पाइपलाइन रिसाव",
                "title_or": "ପାନୀୟ ଜଳ ଯୋଗାଣ, ନଳକୂପ ଏବଂ ପାଇପଲାଇନ୍ ଲିକ୍",
                "description_en": "Eligible for redressal: contaminated water, damaged public standposts, irregular supply timings, and pump failures.",
                "description_hi": "समाधान योग्य: दूषित पानी, टूटे सार्वजनिक नल, अनियमित आपूर्ति और पंप खराबी।",
                "description_or": "ସମାଧାନଯୋଗ୍ୟ: ଦୂଷିତ ପାଣି, ଭଙ୍ଗା ନଳ, ଅନିୟମିତ ଜଳ ଯୋଗାଣ ଏବଂ ପମ୍ପ ଅଚଳ।",
                "reference_note": "Village Water Citizen Charter (24–48h SLA)",
            },
            {
                "is_eligible": True,
                "sort_order": 2,
                "title_en": "Village Roads, Culverts, Drains, Streetlights & Sanitation",
                "title_hi": "गाँव की सड़कें, नालियाँ, स्ट्रीट लाइट और स्वच्छता",
                "title_or": "ଗ୍ରାମ୍ୟ ରାସ୍ତା, ଡ୍ରେନ୍, ଷ୍ଟ୍ରିଟ୍ ଲାଇଟ୍ ଏବଂ ପରିମଳ",
                "description_en": "Eligible for redressal: potholes, clogged drainage, uncollected ward garbage, broken solar streetlights, and public sanitation.",
                "description_hi": "समाधान योग्य: गड्ढे, बंद नालियाँ, कचरा संग्रहण में देरी और खराब स्ट्रीट लाइट।",
                "description_or": "ସମାଧାନଯୋଗ୍ୟ: ରାସ୍ତା ଖାଲଖମା, ବନ୍ଦ ଡ୍ରେନ୍, ଅଳିଆ ଉଠାଣ ବିଳମ୍ବ ଏବଂ ଖରାପ ଆଲୋକୀକରଣ।",
                "reference_note": "Rural Infrastructure & Sanitation Charter",
            },
            {
                "is_eligible": False,
                "sort_order": 3,
                "title_en": "Sub-Judice Court Cases & Police/Criminal Disputes",
                "title_hi": "न्यायालय में विचाराधीन मामले एवं आपराधिक विवाद",
                "title_or": "ଅଦାଲତରେ ବିଚାରାଧୀନ ମାମଲା ଏବଂ ଫୌଜଦାରୀ ବିବାଦ",
                "description_en": "Not taken up on the grievance portal: matters pending before Hon'ble Courts, FIR/criminal investigations, or private civil property litigation.",
                "description_hi": "इस पोर्टल पर स्वीकार्य नहीं: माननीय न्यायालय में लंबित वाद, एफआईआर/अपराध जांच या निजी संपत्ति मुकदमे।",
                "description_or": "ଏହି ପୋର୍ଟାଲରେ ଗ୍ରହଣୀୟ ନୁହେଁ: ଅଦାଲତରେ ଚାଲୁଥିବା ମାମଲା, ପୋଲିସ୍ ତଦନ୍ତ କିମ୍ବା ବ୍ୟକ୍ତିଗତ ଜମି ବିବାଦ।",
                "reference_note": "CPGRAMS Non-Redressable Category Guidelines",
            },
            {
                "is_eligible": False,
                "sort_order": 4,
                "title_en": "RTI Requests & Service/Disciplinary Matter Petitions",
                "title_hi": "सूचना का अधिकार (RTI) एवं सेवा/अनुशासनात्मक मामले",
                "title_or": "ସୂଚନା ଅଧିକାର (RTI) ଏବଂ ସରକାରୀ ସେବା ବିବାଦ",
                "description_en": "Not taken up here: statutory Right to Information requests (use RTI portal), employment service conditions, or commercial suggestions.",
                "description_hi": "यहाँ स्वीकार्य नहीं: आरटीआई अधिनियम के आवेदन, कर्मचारी सेवा शर्तें या व्यावसायिक सुझाव।",
                "description_or": "ଏଠାରେ ଗ୍ରହଣୀୟ ନୁହେଁ: RTI ଆଇନ ଆବେଦନ କିମ୍ବା କର୍ମଚାରୀ ଚାକିରି ସର୍ତ୍ତାବଳୀ।",
                "reference_note": "RTI Act 2005 / Administrative Exclusion Norms",
            },
        ]
        for er in eligibility_seed:
            if not db.query(EligibilityRule).filter(EligibilityRule.title_en == er["title_en"]).first():
                db.add(EligibilityRule(**er, is_active=True))

        db.commit()

        if not include_demo_data:
            logger.info("Skipping demo grievances and demo KB documents (clean slate mode).")
            return

        # 4. Seed Demo Complaints
        complaints_seed = [
            {
                "number": "GRV-2026-001024",
                "user": user_objs["citizen@village.gov.in"],
                "dept": dept_objs["Village Water Department"],
                "category": "Water Supply",
                "title": "Dirty Tap Water Supply in Ward 4",
                "description": "Drinking water coming from the main overhead pipeline in Ward 4 has high turbidity and brownish odor since yesterday morning.",
                "location": "Ward 4, Near Temple Lane",
                "status": ComplaintStatus.UNDER_REVIEW,
                "priority": ComplaintPriority.HIGH,
                "history": [
                    ("Submitted", "SUBMITTED", "Citizen Rajesh Kumar", "Grievance lodged on portal."),
                    ("SUBMITTED", "ACKNOWLEDGED", "Staff Anjali", "Grievance acknowledged by Gram Panchayat."),
                    ("ACKNOWLEDGED", "ASSIGNED", "Staff Anjali", "Assigned to Village Water Department."),
                    ("ASSIGNED", "UNDER_REVIEW", "Officer Vikram", "Inspection team dispatched to Ward 4 pipeline.")
                ]
            },
            {
                "number": "GRV-2026-001025",
                "user": user_objs["citizen@village.gov.in"],
                "dept": dept_objs["Roads & Infrastructure"],
                "category": "Roads",
                "title": "Broken Potholes near Village Main Market",
                "description": "Large potholes formed near the main market entrance after heavy rains, causing traffic congestion and scooter accidents.",
                "location": "Chandanpur Main Market Gate 2",
                "status": ComplaintStatus.IN_PROGRESS,
                "priority": ComplaintPriority.MEDIUM,
                "history": [
                    ("Submitted", "SUBMITTED", "Citizen Rajesh Kumar", "Grievance lodged."),
                    ("SUBMITTED", "ASSIGNED", "Staff Anjali", "Assigned to Roads & Infrastructure."),
                    ("ASSIGNED", "IN_PROGRESS", "Road Inspector", "Bitumen patching work ongoing.")
                ]
            },
            {
                "number": "GRV-2026-001026",
                "user": user_objs["citizen@village.gov.in"],
                "dept": dept_objs["Sanitation & Waste Management"],
                "category": "Sanitation",
                "title": "Garbage Overflow near Primary School",
                "description": "Waste bins near Primary School Ward 2 haven't been cleared for 3 days.",
                "location": "Primary School Ward 2",
                "status": ComplaintStatus.RESOLVED,
                "priority": ComplaintPriority.MEDIUM,
                "history": [
                    ("Submitted", "SUBMITTED", "Citizen Rajesh Kumar", "Grievance submitted."),
                    ("SUBMITTED", "RESOLVED", "Sanitation Supervisor", "Bin emptied and area disinfected.")
                ]
            }
        ]

        for cs in complaints_seed:
            c_existing = db.query(Complaint).filter(Complaint.complaint_number == cs["number"]).first()
            if not c_existing:
                c_existing = Complaint(
                    complaint_number=cs["number"],
                    user_id=cs["user"].id,
                    village_id=village.id,
                    department_id=cs["dept"].id,
                    category=cs["category"],
                    title=cs["title"],
                    description=cs["description"],
                    location=cs["location"],
                    status=cs["status"],
                    priority=cs["priority"]
                )
                db.add(c_existing)
                db.commit()
                db.refresh(c_existing)

                for h_old, h_new, h_by, h_rem in cs["history"]:
                    hist = ComplaintStatusHistory(
                        complaint_id=c_existing.id,
                        old_status=h_old,
                        new_status=h_new,
                        changed_by=h_by,
                        remarks=h_rem
                    )
                    db.add(hist)
                db.commit()

        logger.info("Seeded demo complaints and audit histories.")

        # 5. Seed Knowledge Base Documents (Text & PDF indexing)
        docs_seed = [
            {
                "title": "Gram Panchayat Water Supply Guidelines 2026",
                "dept": "Village Water Department",
                "category": "Water Supply",
                "content": (
                    "GRAM PANCHAYAT CHANDANPUR OFFICIAL WATER SUPPLY CITIZEN CHARTER 2026\n\n"
                    "1. Service Timings: Drinking water is supplied twice daily from 6:00 AM to 9:00 AM and 5:00 PM to 7:00 PM.\n"
                    "2. Complaint Resolution SLA: Drinking water contamination or supply breakdown complaints must be inspected within 24 hours and resolved within 48 hours by the Village Water Department.\n"
                    "3. Pipeline Leaks: Citizens can report major main-line leaks directly to Officer Vikram (+91 98765 11111).\n"
                    "4. Water Testing: Gram Panchayat conducts bi-weekly water quality testing at Ward 1, Ward 2, Ward 3, and Ward 4 public taps."
                )
            },
            {
                "title": "Gramin Housing Scheme Guidelines 2026",
                "dept": "Public Health & Schemes",
                "category": "Government Schemes",
                "content": (
                    "GRAMIN HOUSING SCHEME (PMAY-G) VILLAGE IMPLEMENTATION GUIDELINES 2026\n\n"
                    "1. Financial Assistance: Financial subsidy of Rs 1,20,000 is provided for plain areas and Rs 1,30,000 for hilly areas for pucca house construction.\n"
                    "2. Eligibility: Homeless households and families living in zero, one, or two-room kucha houses as per SECC 2011 data.\n"
                    "3. Application Procedure: Eligible citizens must register at the Gram Panchayat office with Aadhaar card, Job Card number, and bank account details.\n"
                    "4. Installments: Fund transfer is disbursed in 3 direct bank transfer installments linked to construction milestone geotagging."
                )
            },
            {
                "title": "Village Sanitation and Garbage Collection Charter",
                "dept": "Sanitation & Waste Management",
                "category": "Sanitation",
                "content": (
                    "GRAM PANCHAYAT CHANDANPUR SANITATION & WASTE MANAGEMENT RULES\n\n"
                    "1. Waste Collection Schedule: Door-to-door waste collection operates daily between 7:00 AM and 10:00 AM in all wards.\n"
                    "2. Segregation: Citizens must separate wet organic waste (green bin) from dry recyclable waste (blue bin).\n"
                    "3. Overflow Bins SLA: Complaints regarding overflowing public waste bins will be attended to within 12 hours of lodging."
                )
            }
        ]

        from app.config import settings
        data_dir = os.path.join(settings.UPLOAD_DIR, "documents")
        os.makedirs(data_dir, exist_ok=True)

        for ds in docs_seed:
            existing_doc = db.query(Document).filter(Document.title == ds["title"]).first()
            if not existing_doc:
                file_name = ds["title"].lower().replace(" ", "_") + ".txt"
                file_path = os.path.join(data_dir, file_name)
                with open(file_path, "w", encoding="utf-8") as f:
                    f.write(ds["content"])

                rel_path = f"uploads/documents/{file_name}"
                doc = Document(
                    title=ds["title"],
                    file_path=rel_path,
                    document_type="TXT",
                    source="Gram Panchayat Secretariat",
                    department=ds["dept"],
                    village="Gram Panchayat Chandanpur",
                    version="1.0",
                    uploaded_by="System Seeder"
                )
                db.add(doc)
                db.commit()
                db.refresh(doc)

                # Index into Qdrant
                document_parser_service.process_and_index_document(
                    file_path=file_path,
                    document_id=doc.id,
                    title=ds["title"],
                    department=ds["dept"],
                    village="Gram Panchayat Chandanpur",
                    source="Gram Panchayat Secretariat",
                    category=ds["category"],
                    version="1.0"
                )

        logger.info("Database seeding completed successfully.")

    finally:
        db.close()

if __name__ == "__main__":
    seed_database()
