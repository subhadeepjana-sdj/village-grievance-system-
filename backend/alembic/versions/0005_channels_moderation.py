"""Add Phase 6 columns on complaints (submission_channel, duplicate_score, spam screening & review queue).

Revision ID: 0005_channels_moderation
Revises: 0004_public_info_recovery
Create Date: 2026-11-29 07:05:00
"""

from alembic import op
import sqlalchemy as sa


revision = "0005_channels_moderation"
down_revision = "0004_public_info_recovery"
branch_labels = None
depends_on = None


def _column_exists(table_name: str, col_name: str) -> bool:
    insp = sa.inspect(op.get_bind())
    if not insp.has_table(table_name):
        return False
    return any(c.get("name") == col_name for c in insp.get_columns(table_name))


def _index_exists(table_name: str, index_name: str) -> bool:
    insp = sa.inspect(op.get_bind())
    if not insp.has_table(table_name):
        return False
    return any(idx.get("name") == index_name for idx in insp.get_indexes(table_name))


def upgrade() -> None:
    cols = [
        ("submission_channel", sa.Column("submission_channel", sa.String(length=40), nullable=False, server_default="WEB_PORTAL")),
        ("channel_reference_id", sa.Column("channel_reference_id", sa.String(length=120), nullable=True)),
        ("source_language", sa.Column("source_language", sa.String(length=10), nullable=True, server_default="en")),
        ("duplicate_score", sa.Column("duplicate_score", sa.Float(), nullable=True)),
        ("potential_duplicate_of_id", sa.Column("potential_duplicate_of_id", sa.Integer(), nullable=True)),
        ("is_flagged_spam", sa.Column("is_flagged_spam", sa.Boolean(), nullable=False, server_default=sa.text("0"))),
        ("spam_score", sa.Column("spam_score", sa.Float(), nullable=True)),
        ("spam_reason", sa.Column("spam_reason", sa.Text(), nullable=True)),
        ("review_status", sa.Column("review_status", sa.String(length=30), nullable=False, server_default="CLEAR")),
    ]
    with op.batch_alter_table("complaints") as batch_op:
        for col_name, col_def in cols:
            if not _column_exists("complaints", col_name):
                batch_op.add_column(col_def)

    for idx_name, cols_list in [
        ("ix_complaints_submission_channel", ["submission_channel"]),
        ("ix_complaints_is_flagged_spam", ["is_flagged_spam"]),
        ("ix_complaints_review_status", ["review_status"]),
    ]:
        if not _index_exists("complaints", idx_name):
            op.create_index(idx_name, "complaints", cols_list)


def downgrade() -> None:
    for idx_name in [
        "ix_complaints_review_status",
        "ix_complaints_is_flagged_spam",
        "ix_complaints_submission_channel",
    ]:
        if _index_exists("complaints", idx_name):
            op.drop_index(idx_name, table_name="complaints")

    with op.batch_alter_table("complaints") as batch_op:
        for col_name in [
            "review_status",
            "spam_reason",
            "spam_score",
            "is_flagged_spam",
            "potential_duplicate_of_id",
            "duplicate_score",
            "source_language",
            "channel_reference_id",
            "submission_channel",
        ]:
            if _column_exists("complaints", col_name):
                batch_op.drop_column(col_name)
