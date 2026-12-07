"""Per-rep quotas: goals get an optional user_id.

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Rebuild the table so the old single-column unique constraint goes away on every database.
    op.create_table(
        "goals_v2",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("month", sa.String(length=7), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("month", "user_id", name="uq_goal_month_user"),
    )
    op.execute("INSERT INTO goals_v2 (id, month, user_id, amount) SELECT id, month, NULL, amount FROM goals")
    op.drop_table("goals")
    op.rename_table("goals_v2", "goals")
    op.create_index("ix_goals_month", "goals", ["month"])
    op.create_index("ix_goals_user_id", "goals", ["user_id"])
    if op.get_bind().dialect.name == "postgresql":
        op.execute("SELECT setval(pg_get_serial_sequence('goals', 'id'), COALESCE((SELECT MAX(id) FROM goals), 1))")


def downgrade() -> None:
    op.execute("DELETE FROM goals WHERE user_id IS NOT NULL")
    op.drop_index("ix_goals_user_id", table_name="goals")
    op.drop_index("ix_goals_month", table_name="goals")
    with op.batch_alter_table("goals") as batch:
        batch.drop_constraint("uq_goal_month_user", type_="unique")
        batch.drop_column("user_id")
        batch.create_unique_constraint("goals_month_key", ["month"])
