"""Add Phase 1 Governance tables (officers, officer_assignments, appellate_authorities, appeal_reviews) and complaints.assigned_officer_id

Revision ID: 0002_officers_appellate
Revises: 0001_grievance_lifecycle
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "0002_officers_appellate"
down_revision = "0001_grievance_lifecycle"
branch_labels = None
depends_on = None


def _table_exists(name: str) -> bool:
    bind = op.get_bind()
    return inspect(bind).has_table(name)


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    cols = [c["name"] for c in inspect(bind).get_columns(table)]
    return column in cols


def upgrade() -> None:
    if not _table_exists("officers"):
        op.create_table(
            "officers",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, unique=True),
            sa.Column("department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="SET NULL"), nullable=True),
            sa.Column("village_id", sa.Integer(), sa.ForeignKey("villages.id", ondelete="SET NULL"), nullable=True),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("designation", sa.String(120), nullable=False),
            sa.Column("responsibilities", sa.Text(), nullable=True),
            sa.Column("jurisdiction", sa.String(200), nullable=True),
            sa.Column("phone", sa.String(30), nullable=True),
            sa.Column("email", sa.String(120), nullable=False, unique=True),
            sa.Column("is_nodal_officer", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_officers_email", "officers", ["email"], unique=True)
        op.create_index("ix_officers_department_id", "officers", ["department_id"])
        op.create_index("ix_officers_is_nodal", "officers", ["is_nodal_officer"])

    if _table_exists("complaints") and not _column_exists("complaints", "assigned_officer_id"):
        with op.batch_alter_table("complaints") as batch_op:
            batch_op.add_column(sa.Column("assigned_officer_id", sa.Integer(), nullable=True))
            batch_op.create_index("ix_complaints_assigned_officer_id", ["assigned_officer_id"])

    if not _table_exists("officer_assignments"):
        op.create_table(
            "officer_assignments",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False),
            sa.Column("officer_id", sa.Integer(), sa.ForeignKey("officers.id", ondelete="CASCADE"), nullable=False),
            sa.Column("assigned_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("assignment_reason", sa.Text(), nullable=False),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("assigned_at", sa.DateTime(), nullable=False),
            sa.Column("unassigned_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_officer_assignments_complaint_id", "officer_assignments", ["complaint_id"])
        op.create_index("ix_officer_assignments_officer_id", "officer_assignments", ["officer_id"])

    if not _table_exists("appellate_authorities"):
        op.create_table(
            "appellate_authorities",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("officer_id", sa.Integer(), sa.ForeignKey("officers.id", ondelete="CASCADE"), nullable=False),
            sa.Column("department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="SET NULL"), nullable=True),
            sa.Column("authority_level", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("jurisdiction", sa.String(200), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("designated_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_appellate_authorities_officer_id", "appellate_authorities", ["officer_id"])

    if not _table_exists("appeal_reviews"):
        op.create_table(
            "appeal_reviews",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("appeal_id", sa.Integer(), sa.ForeignKey("appeals.id", ondelete="CASCADE"), nullable=False),
            sa.Column("reviewer_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("reviewer_officer_id", sa.Integer(), sa.ForeignKey("officers.id", ondelete="SET NULL"), nullable=True),
            sa.Column("decision", sa.String(40), nullable=False),
            sa.Column("explanation", sa.Text(), nullable=False),
            sa.Column("conflict_checked", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("conflict_override", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("conflict_override_reason", sa.Text(), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_appeal_reviews_appeal_id", "appeal_reviews", ["appeal_id"])


def downgrade() -> None:
    if _table_exists("appeal_reviews"):
        op.drop_table("appeal_reviews")
    if _table_exists("appellate_authorities"):
        op.drop_table("appellate_authorities")
    if _table_exists("officer_assignments"):
        op.drop_table("officer_assignments")
    if _table_exists("complaints") and _column_exists("complaints", "assigned_officer_id"):
        with op.batch_alter_table("complaints") as batch_op:
            batch_op.drop_index("ix_complaints_assigned_officer_id")
            batch_op.drop_column("assigned_officer_id")
    if _table_exists("officers"):
        op.drop_table("officers")
