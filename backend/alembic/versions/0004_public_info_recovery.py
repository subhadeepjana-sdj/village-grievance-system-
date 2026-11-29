"""Add Phase 4 tables (faqs, public_contacts, eligibility_rules, password_reset_tokens).

Revision ID: 0004_public_info_recovery
Revises: 0003_routing_escalations
Create Date: 2026-11-29 06:40:00
"""

from alembic import op
import sqlalchemy as sa


revision = "0004_public_info_recovery"
down_revision = "0003_routing_escalations"
branch_labels = None
depends_on = None


def _table_exists(name: str) -> bool:
    return sa.inspect(op.get_bind()).has_table(name)


def _index_exists(table_name: str, index_name: str) -> bool:
    if not _table_exists(table_name):
        return False
    return any(idx.get("name") == index_name for idx in sa.inspect(op.get_bind()).get_indexes(table_name))


def upgrade() -> None:
    if not _table_exists("faqs"):
        op.create_table(
            "faqs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("category", sa.String(length=80), nullable=False, server_default="General"),
            sa.Column("question_en", sa.String(length=300), nullable=False),
            sa.Column("question_hi", sa.String(length=300), nullable=True),
            sa.Column("question_or", sa.String(length=300), nullable=True),
            sa.Column("answer_en", sa.Text(), nullable=False),
            sa.Column("answer_hi", sa.Text(), nullable=True),
            sa.Column("answer_or", sa.Text(), nullable=True),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
    for idx_name, cols in [("ix_faqs_category", ["category"]), ("ix_faqs_is_active", ["is_active"])]:
        if not _index_exists("faqs", idx_name):
            op.create_index(idx_name, "faqs", cols)

    if not _table_exists("public_contacts"):
        op.create_table(
            "public_contacts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("office_name", sa.String(length=160), nullable=False),
            sa.Column("role_title", sa.String(length=140), nullable=False),
            sa.Column("department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="SET NULL"), nullable=True),
            sa.Column("phone", sa.String(length=50), nullable=True),
            sa.Column("email", sa.String(length=160), nullable=True),
            sa.Column("office_hours", sa.String(length=120), nullable=True),
            sa.Column("address", sa.String(length=260), nullable=True),
            sa.Column("escalation_level", sa.Integer(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
    for idx_name, cols in [
        ("ix_public_contacts_department_id", ["department_id"]),
        ("ix_public_contacts_is_active", ["is_active"]),
    ]:
        if not _index_exists("public_contacts", idx_name):
            op.create_index(idx_name, "public_contacts", cols)

    if not _table_exists("eligibility_rules"):
        op.create_table(
            "eligibility_rules",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("is_eligible", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("title_en", sa.String(length=220), nullable=False),
            sa.Column("title_hi", sa.String(length=220), nullable=True),
            sa.Column("title_or", sa.String(length=220), nullable=True),
            sa.Column("description_en", sa.Text(), nullable=False),
            sa.Column("description_hi", sa.Text(), nullable=True),
            sa.Column("description_or", sa.Text(), nullable=True),
            sa.Column("reference_note", sa.String(length=255), nullable=True),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
    for idx_name, cols in [
        ("ix_eligibility_rules_is_eligible", ["is_eligible"]),
        ("ix_eligibility_rules_is_active", ["is_active"]),
    ]:
        if not _index_exists("eligibility_rules", idx_name):
            op.create_index(idx_name, "eligibility_rules", cols)

    if not _table_exists("password_reset_tokens"):
        op.create_table(
            "password_reset_tokens",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("token_hash", sa.String(length=128), nullable=False, unique=True),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("used_at", sa.DateTime(), nullable=True),
            sa.Column("requested_ip", sa.String(length=64), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
    for idx_name, cols, uniq in [
        ("ix_password_reset_tokens_user_id", ["user_id"], False),
        ("ix_password_reset_tokens_token_hash", ["token_hash"], True),
        ("ix_password_reset_tokens_expires_at", ["expires_at"], False),
    ]:
        if not _index_exists("password_reset_tokens", idx_name):
            op.create_index(idx_name, "password_reset_tokens", cols, unique=uniq)


def downgrade() -> None:
    if _table_exists("password_reset_tokens"):
        op.drop_table("password_reset_tokens")
    if _table_exists("eligibility_rules"):
        op.drop_table("eligibility_rules")
    if _table_exists("public_contacts"):
        op.drop_table("public_contacts")
    if _table_exists("faqs"):
        op.drop_table("faqs")
