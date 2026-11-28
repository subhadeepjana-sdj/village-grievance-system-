"""Add advanced grievance lifecycle tables (reminders, clarifications, feedback, appeals, ATR, interim updates, delivery logs)

Revision ID: 0001_grievance_lifecycle
Revises: 
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "0001_grievance_lifecycle"
down_revision = None
branch_labels = None
depends_on = None


def _table_exists(name: str) -> bool:
    bind = op.get_bind()
    return inspect(bind).has_table(name)


def upgrade() -> None:
    if not _table_exists("sla_policies"):
        op.create_table(
            "sla_policies",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("category", sa.String(100), nullable=False, unique=True),
            sa.Column("sla_hours", sa.Integer(), nullable=False, server_default="48"),
            sa.Column("reminder_cooldown_hours", sa.Integer(), nullable=False, server_default="12"),
            sa.Column("max_reminders", sa.Integer(), nullable=False, server_default="5"),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_sla_policies_category", "sla_policies", ["category"], unique=True)

    if not _table_exists("complaint_reminders"):
        op.create_table(
            "complaint_reminders",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False),
            sa.Column("citizen_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("message", sa.Text(), nullable=True),
            sa.Column("reminder_number", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("status", sa.String(30), nullable=False, server_default="SENT"),
            sa.Column("acknowledged_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("acknowledged_at", sa.DateTime(), nullable=True),
            sa.Column("acknowledgement_note", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_complaint_reminders_complaint_id", "complaint_reminders", ["complaint_id"])

    if not _table_exists("complaint_clarifications"):
        op.create_table(
            "complaint_clarifications",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False),
            sa.Column("requested_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("requested_documents_note", sa.Text(), nullable=True),
            sa.Column("requires_document", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("due_date", sa.DateTime(), nullable=True),
            sa.Column("status", sa.String(30), nullable=False, server_default="OPEN"),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("resolved_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_complaint_clarifications_complaint_id", "complaint_clarifications", ["complaint_id"])

    if not _table_exists("clarification_responses"):
        op.create_table(
            "clarification_responses",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("clarification_id", sa.Integer(), sa.ForeignKey("complaint_clarifications.id", ondelete="CASCADE"), nullable=False),
            sa.Column("citizen_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("response_text", sa.Text(), nullable=False),
            sa.Column("attachment_path", sa.String(255), nullable=True),
            sa.Column("attachment_name", sa.String(255), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_clarification_responses_clarification_id", "clarification_responses", ["clarification_id"])

    if not _table_exists("complaint_feedback"):
        op.create_table(
            "complaint_feedback",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, unique=True),
            sa.Column("citizen_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="SET NULL"), nullable=True),
            sa.Column("rating", sa.Integer(), nullable=False),
            sa.Column("comment", sa.Text(), nullable=True),
            sa.Column("is_issue_resolved", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("flagged_negative", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("reviewed_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("admin_review_note", sa.Text(), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_complaint_feedback_complaint_id", "complaint_feedback", ["complaint_id"], unique=True)

    if not _table_exists("resolution_reports"):
        op.create_table(
            "resolution_reports",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False),
            sa.Column("department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="SET NULL"), nullable=True),
            sa.Column("submitted_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("officer_name", sa.String(120), nullable=False),
            sa.Column("officer_designation", sa.String(120), nullable=False),
            sa.Column("investigation_details", sa.Text(), nullable=False),
            sa.Column("action_taken_report", sa.Text(), nullable=False),
            sa.Column("actions_performed", sa.Text(), nullable=False),
            sa.Column("resolution_explanation", sa.Text(), nullable=False),
            sa.Column("supporting_doc_path", sa.String(255), nullable=True),
            sa.Column("supporting_doc_name", sa.String(255), nullable=True),
            sa.Column("resolution_date", sa.DateTime(), nullable=False),
            sa.Column("is_exception_waiver", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("exception_reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_resolution_reports_complaint_id", "resolution_reports", ["complaint_id"])

    if not _table_exists("appeals"):
        op.create_table(
            "appeals",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("appeal_number", sa.String(50), nullable=False, unique=True),
            sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False),
            sa.Column("citizen_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("resolution_report_id", sa.Integer(), sa.ForeignKey("resolution_reports.id", ondelete="SET NULL"), nullable=True),
            sa.Column("department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="SET NULL"), nullable=True),
            sa.Column("assigned_officer_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("supporting_doc_path", sa.String(255), nullable=True),
            sa.Column("supporting_doc_name", sa.String(255), nullable=True),
            sa.Column("status", sa.String(40), nullable=False, server_default="SUBMITTED"),
            sa.Column("additional_info_request", sa.Text(), nullable=True),
            sa.Column("decision_reason", sa.Text(), nullable=True),
            sa.Column("decided_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("decided_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_appeals_appeal_number", "appeals", ["appeal_number"], unique=True)
        op.create_index("ix_appeals_complaint_id", "appeals", ["complaint_id"])

    if not _table_exists("appeal_status_history"):
        op.create_table(
            "appeal_status_history",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("appeal_id", sa.Integer(), sa.ForeignKey("appeals.id", ondelete="CASCADE"), nullable=False),
            sa.Column("old_status", sa.String(40), nullable=True),
            sa.Column("new_status", sa.String(40), nullable=False),
            sa.Column("changed_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("changed_by_name", sa.String(120), nullable=False),
            sa.Column("remarks", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_appeal_status_history_appeal_id", "appeal_status_history", ["appeal_id"])

    if not _table_exists("interim_updates"):
        op.create_table(
            "interim_updates",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False),
            sa.Column("updated_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("officer_name", sa.String(120), nullable=False),
            sa.Column("update_note", sa.Text(), nullable=False),
            sa.Column("delay_reason", sa.Text(), nullable=False),
            sa.Column("revised_expected_date", sa.DateTime(), nullable=True),
            sa.Column("is_delay_alert", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_interim_updates_complaint_id", "interim_updates", ["complaint_id"])

    if not _table_exists("notification_delivery_logs"):
        op.create_table(
            "notification_delivery_logs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("notification_id", sa.String(36), sa.ForeignKey("notifications.id", ondelete="CASCADE"), nullable=False),
            sa.Column("channel", sa.String(20), nullable=False),
            sa.Column("recipient_address", sa.String(160), nullable=True),
            sa.Column("provider", sa.String(60), nullable=True),
            sa.Column("status", sa.String(30), nullable=False, server_default="PENDING"),
            sa.Column("retry_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("last_attempt_at", sa.DateTime(), nullable=True),
            sa.Column("delivered_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_notification_delivery_logs_notification_id", "notification_delivery_logs", ["notification_id"])


def downgrade() -> None:
    for table in [
        "notification_delivery_logs",
        "interim_updates",
        "appeal_status_history",
        "appeals",
        "resolution_reports",
        "complaint_feedback",
        "clarification_responses",
        "complaint_clarifications",
        "complaint_reminders",
        "sla_policies",
    ]:
        if _table_exists(table):
            op.drop_table(table)
