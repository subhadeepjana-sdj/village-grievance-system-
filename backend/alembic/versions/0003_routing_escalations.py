"""Add Phase 2 tables (routing_rules, complaint_transfers, escalation_rules, complaint_escalations, background_job_runs)

Revision ID: 0003_routing_escalations
Revises: 0002_officers_appellate
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "0003_routing_escalations"
down_revision = "0002_officers_appellate"
branch_labels = None
depends_on = None


def _table_exists(name: str) -> bool:
    bind = op.get_bind()
    return inspect(bind).has_table(name)


def upgrade() -> None:
    if not _table_exists("routing_rules"):
        op.create_table(
            "routing_rules",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("category", sa.String(100), nullable=True),
            sa.Column("keywords_json", sa.Text(), nullable=True),
            sa.Column("location_pattern", sa.String(200), nullable=True),
            sa.Column("target_department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="CASCADE"), nullable=False),
            sa.Column("target_officer_id", sa.Integer(), sa.ForeignKey("officers.id", ondelete="SET NULL"), nullable=True),
            sa.Column("priority_weight", sa.Integer(), nullable=False, server_default="10"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_routing_rules_category", "routing_rules", ["category"])

    if not _table_exists("complaint_transfers"):
        op.create_table(
            "complaint_transfers",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False),
            sa.Column("from_department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="SET NULL"), nullable=True),
            sa.Column("to_department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="CASCADE"), nullable=False),
            sa.Column("from_officer_id", sa.Integer(), sa.ForeignKey("officers.id", ondelete="SET NULL"), nullable=True),
            sa.Column("to_officer_id", sa.Integer(), sa.ForeignKey("officers.id", ondelete="SET NULL"), nullable=True),
            sa.Column("transferred_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("transferred_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_complaint_transfers_complaint_id", "complaint_transfers", ["complaint_id"])

    if not _table_exists("escalation_rules"):
        op.create_table(
            "escalation_rules",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("category", sa.String(100), nullable=False, server_default="Default"),
            sa.Column("level", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("trigger_after_hours", sa.Integer(), nullable=False, server_default="12"),
            sa.Column("target_role", sa.String(40), nullable=False, server_default="ADMIN"),
            sa.Column("target_officer_id", sa.Integer(), sa.ForeignKey("officers.id", ondelete="SET NULL"), nullable=True),
            sa.Column("notify_citizen", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_escalation_rules_category", "escalation_rules", ["category"])

    if not _table_exists("complaint_escalations"):
        op.create_table(
            "complaint_escalations",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False),
            sa.Column("rule_id", sa.Integer(), sa.ForeignKey("escalation_rules.id", ondelete="SET NULL"), nullable=True),
            sa.Column("level", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("escalated_from_id", sa.Integer(), sa.ForeignKey("officers.id", ondelete="SET NULL"), nullable=True),
            sa.Column("escalated_to_id", sa.Integer(), sa.ForeignKey("officers.id", ondelete="SET NULL"), nullable=True),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("is_auto", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("resolved_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("complaint_id", "level", name="uq_complaint_escalation_level"),
        )
        op.create_index("ix_complaint_escalations_complaint_id", "complaint_escalations", ["complaint_id"])

    if not _table_exists("background_job_runs"):
        op.create_table(
            "background_job_runs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("job_name", sa.String(80), nullable=False),
            sa.Column("run_key", sa.String(120), nullable=True, unique=True),
            sa.Column("status", sa.String(30), nullable=False, server_default="COMPLETED"),
            sa.Column("processed_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("details_json", sa.Text(), nullable=True),
            sa.Column("started_at", sa.DateTime(), nullable=False),
            sa.Column("completed_at", sa.DateTime(), nullable=True),
            sa.Column("error_message", sa.Text(), nullable=True),
        )
        op.create_index("ix_background_job_runs_job_name", "background_job_runs", ["job_name"])
        op.create_index("ix_background_job_runs_run_key", "background_job_runs", ["run_key"], unique=True)


def downgrade() -> None:
    for tbl in ("background_job_runs", "complaint_escalations", "escalation_rules", "complaint_transfers", "routing_rules"):
        if _table_exists(tbl):
            op.drop_table(tbl)
