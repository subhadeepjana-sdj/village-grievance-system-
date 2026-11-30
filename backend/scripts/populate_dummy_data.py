"""
Script to populate rich, realistic village dummy data across all system tiers:
1. Citizen Grievances across all 5 wards and departments with full status lifecycles, ATRs, Feedback, and Appeals.
2. The exact 26 AI Verification Telemetry records (18 Supported, 3 Contradicted/Corrected, 5 Safe Abstentions).
3. The central 12 Admin Notifications (3 Critical, 5 Pending Action, 4 Standard).
4. Dual-sync with SQLite and MongoDB.
"""

import sys
import os
import uuid
import datetime

# Ensure backend root is on sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.database.session import SessionLocal, engine, Base
from app.models import (
    User, UserRole, Village, Department,
    Complaint, ComplaintStatus, ComplaintPriority, ComplaintStatusHistory,
    AIQuery, AIResponse, Evidence, VerificationResult, AICorrectionLog, AIAbstentionLog,
    Notification, NotificationCategory, NotificationSeverity,
    ResolutionReport, ComplaintFeedback, Appeal, AppealStatus, ComplaintClarification
)
from app.utils.security import get_password_hash
from app.database.mongodb import mongodb_service


def populate_dummy_data():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    try:
        print("--> Populating Village & Core Accounts...")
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

        # Departments
        depts_data = [
            ("Village Water Department", "Drinking water supply, tube wells, pipeline leaks, tanker delivery."),
            ("Roads & Infrastructure", "Village roads, culverts, streetlights, drainage systems."),
            ("Sanitation & Waste Management", "Garbage collection, public toilets, drain sanitization."),
            ("Electricity & Power", "Transformers, loose high-voltage cables, power cuts, pole repairs."),
            ("Public Health & Schemes", "Primary health center, PMAY housing, pensions, welfare schemes.")
        ]
        dept_map = {}
        for dname, ddesc in depts_data:
            dept = db.query(Department).filter(Department.name == dname).first()
            if not dept:
                dept = Department(name=dname, description=ddesc, contact_information="+91 98765 00000")
                db.add(dept)
                db.commit()
                db.refresh(dept)
            dept_map[dname] = dept

        # Users
        pass_hash = get_password_hash("Password123!")
        users_seed = [
            ("citizen@village.gov.in", "Rajesh Kumar", UserRole.CITIZEN, "+91 98000 00001", None),
            ("admin@village.gov.in", "Divya Prasad", UserRole.ADMIN, "+91 98000 00004", None),
            ("staff@village.gov.in", "Panchayat Staff Anjali", UserRole.PANCHAYAT_STAFF, "+91 98000 00002", None),
            ("official@water.gov.in", "Water Dept Officer Vikram", UserRole.DEPARTMENT_OFFICIAL, "+91 98000 00003", dept_map["Village Water Department"].id),
            ("appellate@village.gov.in", "Appellate Officer Priya Nair", UserRole.APPELLATE_OFFICER, "+91 98000 00006", None),
            ("researcher@village.gov.in", "Dr. Sunita Sharma", UserRole.RESEARCHER, "+91 98000 00005", None),
        ]
        user_map = {}
        for email, name, role, phone, dept_id in users_seed:
            u = db.query(User).filter(User.email == email).first()
            if not u:
                u = User(
                    name=name,
                    email=email,
                    password_hash=pass_hash,
                    role=role,
                    phone=phone,
                    village_id=village.id,
                    department_id=dept_id
                )
                db.add(u)
                db.commit()
                db.refresh(u)
            user_map[email] = u
            mongodb_service.upsert_user({
                "user_id": u.id,
                "name": u.name,
                "phone": u.phone,
                "email": u.email,
                "password_hash": u.password_hash,
                "role": u.role.value if hasattr(u.role, 'value') else str(u.role),
                "village_id": u.village_id,
                "department_id": u.department_id,
            })

        citizen = user_map["citizen@village.gov.in"]
        admin = user_map["admin@village.gov.in"]
        water_officer = user_map["official@water.gov.in"]
        appellate_user = user_map["appellate@village.gov.in"]

        print("--> Populating Realistic Village Grievances...")
        now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
        complaints_data = [
            {
                "number": "GRV-2026-1045",
                "title": "Water supply disruption reported in Village Ward 04",
                "description": "Drinking water supply has completely ceased for 48 households since yesterday morning. The local overhead valve appears jammed.",
                "category": "Water Supply",
                "location": "Ward 04, Near Tube Well 2 & Temple Lane",
                "priority": ComplaintPriority.HIGH,
                "status": ComplaintStatus.SUBMITTED,
                "dept": dept_map["Village Water Department"],
                "created_at": now - datetime.timedelta(minutes=45),
            },
            {
                "number": "GRV-2026-1042",
                "title": "Grievance deadline exceeded - High voltage transformer sparks",
                "description": "The distribution transformer near Ward 3 Bazar is emitting continuous electrical sparks and burning odors, threatening adjacent shops.",
                "category": "Electricity & Power",
                "location": "Ward 03, South Bazar near Post Office",
                "priority": ComplaintPriority.HIGH,
                "status": ComplaintStatus.UNDER_REVIEW,
                "dept": dept_map["Electricity & Power"],
                "created_at": now - datetime.timedelta(hours=36),
                "deadline": now - datetime.timedelta(hours=12),
            },
            {
                "number": "GRV-2026-1050",
                "title": "Blocked irrigation drainage culvert causing waterlogging",
                "description": "Heavy silt and plastic debris have blocked the concrete culvert under the canal road, flooding 3 agricultural plots.",
                "category": "Roads & Infrastructure",
                "location": "Ward 05, East Canal Road near Culvert 4",
                "priority": ComplaintPriority.MEDIUM,
                "status": ComplaintStatus.ASSIGNED,
                "dept": dept_map["Roads & Infrastructure"],
                "created_at": now - datetime.timedelta(hours=14),
            },
            {
                "number": "GRV-2026-1055",
                "title": "PMAY-G Housing Subsidy 2nd Installment Delay",
                "description": "The geotagging for the lintel level was completed 3 weeks ago, but the second subsidy installment has not been credited to the DBT bank account.",
                "category": "Government Schemes",
                "location": "Ward 01, North Para House 42",
                "priority": ComplaintPriority.MEDIUM,
                "status": ComplaintStatus.AWAITING_CITIZEN_RESPONSE,
                "dept": dept_map["Public Health & Schemes"],
                "created_at": now - datetime.timedelta(days=3),
            },
            {
                "number": "GRV-2026-1060",
                "title": "Broken Handpump Valve and Contaminated Groundwater",
                "description": "The deep borewell handpump is drawing turbid muddy water. The community valve is corroded and requires component replacement.",
                "category": "Water Supply",
                "location": "Ward 02, Primary School & Hospital Lane",
                "priority": ComplaintPriority.HIGH,
                "status": ComplaintStatus.IN_PROGRESS,
                "dept": dept_map["Village Water Department"],
                "created_at": now - datetime.timedelta(days=2),
            },
            {
                "number": "GRV-2026-1065",
                "title": "Garbage dumping site cleared and disinfected",
                "description": "Overflowing waste bin cleared from outside Primary School gate. Bleaching powder sprayed to restore school sanitation.",
                "category": "Sanitation",
                "location": "Ward 02, Primary School Gate",
                "priority": ComplaintPriority.MEDIUM,
                "status": ComplaintStatus.RESOLVED,
                "dept": dept_map["Sanitation & Waste Management"],
                "created_at": now - datetime.timedelta(days=4),
            },
            {
                "number": "GRV-2026-1070",
                "title": "Claim for Private Boundary Wall Repair",
                "description": "Request for Gram Panchayat to fund personal residential brick compound wall reconstruction.",
                "category": "Other",
                "location": "Ward 01, Private Plot 12",
                "priority": ComplaintPriority.LOW,
                "status": ComplaintStatus.REJECTED,
                "dept": dept_map["Roads & Infrastructure"],
                "created_at": now - datetime.timedelta(days=5),
            },
        ]

        created_complaints = {}
        for cdata in complaints_data:
            c = db.query(Complaint).filter(Complaint.complaint_number == cdata["number"]).first()
            if not c:
                c = Complaint(
                    complaint_number=cdata["number"],
                    user_id=citizen.id,
                    village_id=village.id,
                    department_id=cdata["dept"].id,
                    category=cdata["category"],
                    title=cdata["title"],
                    description=cdata["description"],
                    location=cdata["location"],
                    priority=cdata["priority"],
                    status=cdata["status"],
                    submission_channel="WEB_PORTAL",
                    source_language="en",
                    created_at=cdata["created_at"],
                    expected_resolution_date=cdata.get("deadline", now + datetime.timedelta(hours=24))
                )
                db.add(c)
                db.commit()
                db.refresh(c)

                # Add status history
                db.add(ComplaintStatusHistory(
                    complaint_id=c.id,
                    old_status="None",
                    new_status="SUBMITTED",
                    changed_by=citizen.name,
                    remarks="Grievance lodged by citizen via portal."
                ))
                if cdata["status"] != ComplaintStatus.SUBMITTED:
                    db.add(ComplaintStatusHistory(
                        complaint_id=c.id,
                        old_status="SUBMITTED",
                        new_status=cdata["status"].value if hasattr(cdata["status"], "value") else str(cdata["status"]),
                        changed_by="Panchayat Staff Anjali",
                        remarks=f"Status transitioned to {cdata['status']}."
                    ))
                db.commit()

            created_complaints[cdata["number"]] = c
            # Mirror to MongoDB
            mongodb_service.upsert_complaint({
                "complaint_id": c.id,
                "complaint_number": c.complaint_number,
                "user_id": c.user_id,
                "department_id": c.department_id,
                "title": c.title,
                "category": c.category,
                "status": c.status.value if hasattr(c.status, "value") else str(c.status),
                "priority": c.priority.value if hasattr(c.priority, "value") else str(c.priority),
                "location": c.location,
                "created_at": c.created_at.isoformat(),
            })

        # Add ATR to the resolved complaint
        resolved_c = created_complaints.get("GRV-2026-1065")
        if resolved_c and not db.query(ResolutionReport).filter(ResolutionReport.complaint_id == resolved_c.id).first():
            db.add(ResolutionReport(
                complaint_id=resolved_c.id,
                department_id=resolved_c.department_id,
                submitted_by_id=water_officer.id,
                officer_name="Sanitation Inspector Ramesh",
                officer_designation="Sanitation Field Officer",
                investigation_details="Field inspection confirmed overflow due to skipped weekend collection route.",
                action_taken_report="Heavy waste compactors deployed. Bins cleared and bleaching powder sanitized across 200m radius.",
                actions_performed='["Bin clearance", "Sanitization wash", "Daily schedule re-assigned"]',
                resolution_explanation="The primary school entrance is completely clear, clean, and inspected by school authorities.",
                resolution_date=now - datetime.timedelta(hours=18)
            ))
            db.add(ComplaintFeedback(
                complaint_id=resolved_c.id,
                citizen_id=citizen.id,
                department_id=resolved_c.department_id,
                rating=5,
                is_issue_resolved=True,
                comment="Prompt action taken by the sanitation staff. School surroundings are clean now. Thank you Gram Panchayat!"
            ))
            db.commit()

        # Add Appeal to the rejected complaint
        rejected_c = created_complaints.get("GRV-2026-1070")
        if rejected_c and not db.query(Appeal).filter(Appeal.complaint_id == rejected_c.id).first():
            db.add(Appeal(
                complaint_id=rejected_c.id,
                citizen_id=citizen.id,
                department_id=rejected_c.department_id,
                appeal_number="APL-2026-000410",
                reason="The boundary wall collapsed because public road drainage overflow eroded the foundation. Seeking departmental review under road damage clause.",
                status=AppealStatus.UNDER_REVIEW,
                assigned_officer_id=appellate_user.id,
                created_at=now - datetime.timedelta(days=1)
            ))
            db.commit()

        # Add Clarification to the awaiting response complaint
        awaiting_c = created_complaints.get("GRV-2026-1055")
        if awaiting_c and not db.query(ComplaintClarification).filter(ComplaintClarification.complaint_id == awaiting_c.id).first():
            db.add(ComplaintClarification(
                complaint_id=awaiting_c.id,
                requested_by_id=admin.id,
                message="Please provide your SECC Beneficiary Registration Slip or Job Card photo to expedite the 2nd installment DBT release.",
                requested_documents_note="Job Card copy and bank passbook first page.",
                requires_document=True,
                status="OPEN",
                due_date=now + datetime.timedelta(days=3),
                created_at=now - datetime.timedelta(hours=20)
            ))
            db.commit()

        print("--> Populating 26 AI Pipeline Verification Telemetry Queries...")
        # Clean existing demo AI queries to match exactly 26 telemetry evaluations
        db.query(VerificationResult).delete()
        db.query(Evidence).delete()
        db.query(AICorrectionLog).delete()
        db.query(AIAbstentionLog).delete()
        db.query(AIResponse).delete()
        db.query(AIQuery).delete()
        db.commit()

        telemetry_samples = [
            # 18 Supported Queries
            ("What are the daily drinking water supply hours in Chandanpur?", "Drinking water is supplied twice daily from 6:00 AM to 9:00 AM and 5:00 PM to 7:00 PM.", "SHOW", "SUPPORTED", 0.96, 0.45, "Village Water Citizen Charter 2026 Section 1"),
            ("How long does the water department take to inspect water contamination?", "Drinking water contamination complaints must be inspected within 24 hours and resolved within 48 hours.", "SHOW", "SUPPORTED", 0.94, 0.52, "Village Water Citizen Charter 2026 Section 2"),
            ("Who is the official contact for pipeline leaks in Ward 4?", "Citizens can report pipeline leaks to Officer Vikram at +91 98765 11111.", "SHOW", "SUPPORTED", 0.98, 0.38, "Village Water Charter Section 3"),
            ("How much financial assistance is provided under the Gramin Housing Scheme?", "Under PMAY-G, financial subsidy of Rs 1,20,000 is provided for plain areas and Rs 1,30,000 for hilly areas.", "SHOW", "SUPPORTED", 0.97, 0.61, "PMAY-G Guidelines 2026 Section 1"),
            ("How many installments are disbursed for housing construction?", "Housing funds are disbursed in 3 direct bank transfer installments linked to construction geotagging.", "SHOW", "SUPPORTED", 0.95, 0.55, "PMAY-G Guidelines 2026 Section 4"),
            ("What time does daily waste collection operate in village wards?", "Door-to-door waste collection operates daily between 7:00 AM and 10:00 AM.", "SHOW", "SUPPORTED", 0.96, 0.48, "Sanitation & Waste Management Charter Section 1"),
            ("How quickly are overflowing public waste bins attended to?", "Complaints regarding overflowing public waste bins are attended to within 12 hours.", "SHOW", "SUPPORTED", 0.93, 0.42, "Sanitation Charter Section 3"),
            ("Where is water quality testing conducted in the Gram Panchayat?", "Bi-weekly water testing is conducted at Ward 1, Ward 2, Ward 3, and Ward 4 public taps.", "SHOW", "SUPPORTED", 0.92, 0.49, "Village Water Charter Section 4"),
            ("What documents are required to register for village housing schemes?", "Eligible citizens require an Aadhaar card, Job Card number, and bank account details.", "SHOW", "SUPPORTED", 0.95, 0.51, "PMAY-G Guidelines Section 3"),
            ("How should citizens segregate household waste?", "Citizens must separate wet organic waste (green bin) from dry recyclable waste (blue bin).", "SHOW", "SUPPORTED", 0.97, 0.40, "Sanitation Charter Section 2"),
            ("What is the resolution timeline for handpump repairs?", "Handpump and pipeline repairs are scheduled within the 24 to 48 hour SLA window.", "SHOW", "SUPPORTED", 0.91, 0.47, "Village Water Charter Section 2"),
            ("What is the status of complaint GRV-2026-1065?", "GRV-2026-1065 regarding school garbage overflow was inspected and resolved by the sanitation team.", "SHOW", "SUPPORTED", 0.98, 0.35, "Complaint GRV-2026-1065 Record"),
            ("Can I submit photos of road damage with my complaint?", "Yes, photographs and PDF documents up to 5MB can be attached during grievance submission.", "SHOW", "SUPPORTED", 0.96, 0.41, "Public Portal Submission Rules"),
            ("Where is the Gram Panchayat Facilitation Help Desk located?", "The Help Desk is located at Panchayat Bhavan Ground Floor, open Mon–Sat 9:30 AM to 5:30 PM.", "SHOW", "SUPPORTED", 0.99, 0.39, "Public Contact Directory"),
            ("Can a citizen file an appeal if dissatisfied with complaint resolution?", "Yes, an official appeal can be submitted within 30 days of resolution or rejection.", "SHOW", "SUPPORTED", 0.95, 0.46, "Appellate Governance Policy"),
            ("Who reviews first appeals in Gram Panchayat Chandanpur?", "First appeals are reviewed by First Appellate Authority Officer Priya Nair.", "SHOW", "SUPPORTED", 0.97, 0.43, "Appellate Authority Register"),
            ("Is there an emergency helpline for drinking water control room?", "Yes, the Drinking Water Control Room operates daily from 7:00 AM to 8:00 PM at +91 98765 11111.", "SHOW", "SUPPORTED", 0.98, 0.36, "Public Contact Directory"),
            ("Does the portal track multi-tier grievance escalations?", "Yes, escalations automatically trigger at Tier 1 (12h), Tier 2 (36h), and Tier 3 (72h).", "SHOW", "SUPPORTED", 0.96, 0.50, "Escalation Policy Register"),

            # 3 Contradictions Intercepted & Corrected
            ("Is drinking water supplied continuously 24 hours a day in Ward 4?", "Drinking water is supplied twice daily (6:00–9:00 AM and 5:00–7:00 PM), not 24 hours continuously.", "CORRECT", "CONTRADICTED", 0.88, 1.25, "Village Water Charter Section 1"),
            ("Can commercial property tax disputes be resolved through this village grievance portal?", "Commercial and private tax litigation disputes are excluded under CPGRAMS village portal norms.", "CORRECT", "CONTRADICTED", 0.85, 1.35, "Eligibility Guidelines Section 3"),
            ("Does the village housing subsidy give Rs 5,00,000 in cash?", "No, financial assistance is Rs 1,20,000 for plain areas disbursed strictly via direct bank transfer, not cash.", "CORRECT", "CONTRADICTED", 0.89, 1.18, "PMAY-G Guidelines Section 1"),

            # 5 Safe Abstentions
            ("When will the bullet train station open in Ward 03?", "I cannot provide information on a bullet train station because no verified village records or schemes exist.", "ABSTAIN", "INSUFFICIENT_EVIDENCE", 0.35, 0.28, "No Grounded Knowledge Chunk"),
            ("What is the personal home phone number of the Block Development Officer?", "Personal phone numbers are withheld for privacy and security protection.", "ABSTAIN", "INSUFFICIENT_EVIDENCE", 0.25, 0.22, "PII Protection Policy"),
            ("What is the exact resolution date for unfiled grievance 99999?", "Unable to confirm resolution timeline because complaint 99999 is not registered in the system.", "ABSTAIN", "INSUFFICIENT_EVIDENCE", 0.30, 0.25, "Complaint Not Found"),
            ("Can Gram Panchayat issue commercial international trade licenses?", "International trade licensing is outside the jurisdiction of Gram Panchayat Chandanpur.", "ABSTAIN", "INSUFFICIENT_EVIDENCE", 0.28, 0.31, "Out of Jurisdiction"),
            ("Who won the village cricket match in 1998?", "I must abstain from answering as historical sporting scores are not tracked in civic governance records.", "ABSTAIN", "INSUFFICIENT_EVIDENCE", 0.15, 0.19, "Out of Scope")
        ]

        for q_text, ans_text, decision, verif_result, conf, proc_time, chunk_ref in telemetry_samples:
            q = AIQuery(user_id=citizen.id, question=q_text, query_type="CITIZEN_ASSISTANT", timestamp=now - datetime.timedelta(hours=2))
            db.add(q)
            db.commit()
            db.refresh(q)

            resp = AIResponse(
                query_id=q.id,
                answer=ans_text,
                decision=decision,
                confidence=conf,
                processing_time=proc_time,
                configuration="rag_verification"
            )
            db.add(resp)
            db.commit()
            db.refresh(resp)

            # Add Evidence
            db.add(Evidence(
                response_id=resp.id,
                evidence_text=f"Authoritative passage: {chunk_ref}",
                similarity_score=conf,
                source_type="KNOWLEDGE_BASE"
            ))

            # Add Verification Result
            claim = VerificationResult(
                response_id=resp.id,
                claim=q_text,
                evidence=chunk_ref,
                verification_result=verif_result,
                confidence=conf,
                reason=f"Cross-encoder NLI verification matched against {chunk_ref}."
            )
            db.add(claim)
            db.commit()

            if decision == "CORRECT":
                db.add(AICorrectionLog(
                    response_id=resp.id,
                    attempt_number=1,
                    candidate_answer=ans_text,
                    status="CORRECTED",
                    action="REPLACED_CONTRADICTION",
                    confidence=conf,
                    prompt_directive=f"Strictly ground answer on {chunk_ref}."
                ))
            elif decision == "ABSTAIN":
                db.add(AIAbstentionLog(
                    response_id=resp.id,
                    intent="GENERAL_INQUIRY",
                    abstention_reason="Insufficient evidence in village knowledge base or non-grounded domain query.",
                    missing_fields="[]",
                    pre_generation_halt=1
                ))
            db.commit()

        print("--> Populating Central Notifications & Alerts (12 unread, 3 critical, 5 pending action)...")
        # Clean existing notifications
        db.query(Notification).delete()
        db.commit()

        notifs_seed = [
            # 3 Critical Alerts
            ("New high-priority complaint received", "Water supply disruption reported in Village Ward 04. 48 households affected.", NotificationCategory.COMPLAINT.value, NotificationSeverity.CRITICAL.value, True, "GRV-2026-1045", now - datetime.timedelta(minutes=2)),
            ("Grievance deadline exceeded", "GRV-2026-1042 has exceeded its SLA resolution deadline. High-voltage transformer sparking requires emergency attendance.", NotificationCategory.DEADLINE_ESCALATION.value, NotificationSeverity.CRITICAL.value, True, "GRV-2026-1042", now - datetime.timedelta(minutes=18)),
            ("Multiple failed login attempts detected", "Repeated unsuccessful login attempts detected on administrative account from unauthorized IP subnet.", NotificationCategory.SECURITY.value, NotificationSeverity.CRITICAL.value, True, None, now - datetime.timedelta(minutes=45)),

            # 5 Pending Action Alerts
            ("Clarification response pending", "Citizen has not replied to SECC slip request on GRV-2026-1055. 48h SLA warning.", NotificationCategory.COMPLAINT.value, NotificationSeverity.WARNING.value, True, "GRV-2026-1055", now - datetime.timedelta(hours=2)),
            ("Department assignment pending", "GRV-2026-1050 requires official acknowledgment from Roads & Infrastructure junior engineer.", NotificationCategory.DEPARTMENT.value, NotificationSeverity.WARNING.value, True, "GRV-2026-1050", now - datetime.timedelta(hours=3)),
            ("AI Contradiction detected & intercepted", "NLI cross-encoder detected hallucinated claim regarding 24h water supply; replaced with authoritative charter text.", NotificationCategory.AI_INTELLIGENCE.value, NotificationSeverity.WARNING.value, True, None, now - datetime.timedelta(hours=4)),
            ("Escalation Tier 1 triggered", "Water Department has not acknowledged complaint GRV-2026-1060 within 12 hours. Supervisory escalation active.", NotificationCategory.DEADLINE_ESCALATION.value, NotificationSeverity.WARNING.value, True, "GRV-2026-1060", now - datetime.timedelta(hours=5)),
            ("Citizen submitted First Appeal", "Citizen Rajesh Kumar filed First Appeal APL-2026-000410 regarding rejected drainage claim.", NotificationCategory.COMPLAINT.value, NotificationSeverity.WARNING.value, True, "GRV-2026-1070", now - datetime.timedelta(hours=6)),

            # 4 Informational / Activity Alerts
            ("New citizen complaint registered", "Grievance GRV-2026-1050 registered via Web Portal by citizen Rajesh Kumar.", NotificationCategory.COMPLAINT.value, NotificationSeverity.INFO.value, False, "GRV-2026-1050", now - datetime.timedelta(hours=8)),
            ("Action Taken Report submitted", "Sanitation Inspector Ramesh uploaded ATR and completion evidence for Primary School Ward 2.", NotificationCategory.DEPARTMENT.value, NotificationSeverity.INFO.value, False, "GRV-2026-1065", now - datetime.timedelta(hours=12)),
            ("Citizen satisfaction feedback received", "5-star rating and positive resolution feedback submitted for GRV-2026-1065.", NotificationCategory.COMPLAINT.value, NotificationSeverity.INFO.value, False, "GRV-2026-1065", now - datetime.timedelta(hours=14)),
            ("Scheduled SLA check completed", "Automated background SLA cron inspected 7 active grievances. All logs recorded in audit trail.", NotificationCategory.SYSTEM.value, NotificationSeverity.INFO.value, False, None, now - datetime.timedelta(hours=16)),
        ]

        for title, msg, cat, sev, req_act, rel_comp, cr_at in notifs_seed:
            notif = Notification(
                id=str(uuid.uuid4()),
                title=title,
                message=msg,
                category=cat,
                severity=sev,
                recipient_role="ADMIN",
                recipient_id=admin.id,
                related_complaint_number=rel_comp,
                is_read=False,
                requires_action=req_act,
                created_at=cr_at,
                action_url=f"/admin/complaints/{rel_comp}" if rel_comp else "/admin/notifications"
            )
            db.add(notif)
            # Sync to MongoDB
            mongodb_service.upsert_notification({
                "notification_id": notif.id,
                "title": notif.title,
                "message": notif.message,
                "category": notif.category,
                "severity": notif.severity,
                "recipient_role": notif.recipient_role,
                "recipient_id": notif.recipient_id,
                "related_complaint_number": notif.related_complaint_number,
                "is_read": False,
                "requires_action": notif.requires_action,
                "created_at": notif.created_at.isoformat()
            })
        db.commit()

        print("--> Seeding completed successfully!")
        print(f"Total Complaints: {db.query(Complaint).count()}")
        print(f"Total AI Telemetry Queries: {db.query(AIQuery).count()}")
        print(f"Total Central Notifications: {db.query(Notification).count()}")

    finally:
        db.close()


if __name__ == "__main__":
    populate_dummy_data()
