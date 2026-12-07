"""Command line helpers.

    python -m app.cli create-admin --email you@example.com --name "Your Name"
    python -m app.cli seed-demo            # demo team + 90 days of realistic data
"""

from __future__ import annotations

import argparse
import getpass
import random
import sys
from datetime import datetime, timedelta
from decimal import Decimal

from app.core.security import MIN_PASSWORD_LENGTH, hash_password
from app.db import SessionLocal
from app.models import Activity, Goal, Lead, Meeting, Payment, SetterDaily, User
from app.services import settings_store
from app.timeutil import utcnow


def create_admin(email: str, name: str, password: str | None) -> None:
    if not password:
        print("Type a password and press Enter. Nothing shows on screen while you type; that is normal.")
        password = getpass.getpass("Password (min 10 characters): ")
        if len(password) >= MIN_PASSWORD_LENGTH and getpass.getpass("Type it again: ") != password:
            sys.exit("The two passwords didn't match. Run the command again.")
    if len(password) < MIN_PASSWORD_LENGTH:
        sys.exit("Password must be at least 10 characters.")
    with SessionLocal() as db:
        if db.query(User).filter(User.email == email.lower()).first():
            sys.exit("A user with that email already exists.")
        db.add(User(email=email.lower(), full_name=name, role="admin", password_hash=hash_password(password)))
        db.commit()
    print(f"Admin {email} created.")


FIRST = ["Aino", "Mikko", "Sara", "Jonas", "Leila", "Omar", "Emma", "Noah", "Mia", "Elias", "Lucas", "Ava",
         "Ella", "Oliver", "Sofia", "Hugo", "Nora", "Leo", "Iris", "Adam", "Zara", "Ilyas", "Hanna", "Max"]
LAST = ["Virtanen", "Korhonen", "Khan", "Nieminen", "Smith", "Ahmed", "Laine", "Berg", "Garcia", "Mäkinen",
        "Novak", "Rossi", "Silva", "Kim", "Lehtonen", "Hughes", "Patel", "Weber"]
COMPANIES = ["Northwind Studio", "Polar Fitness", "Kide Coaching", "Arctic Ads", "Nordic Bloom", "Sauna Labs",
             "Bright Path", "Lumo Agency", "Helix Consulting", "Fjord Media", None, None]


def seed_demo(days: int = 90, seed: int = 7) -> None:
    rnd = random.Random(seed)
    pw = hash_password("demo-password-123")
    with SessionLocal() as db:
        if db.query(Lead).count():
            sys.exit("Database already has leads. Seed only into an empty database.")
        team = {}
        for email, name, role, pct in [
            ("admin@demo.clientharbour.app", "Demo Admin", "admin", 0),
            ("manager@demo.clientharbour.app", "Maya Manager", "manager", 0),
            ("sam@demo.clientharbour.app", "Sam Setter", "setter", 5),
            ("sofia@demo.clientharbour.app", "Sofia Setter", "setter", 5),
            ("carl@demo.clientharbour.app", "Carl Closer", "closer", 10),
            ("chloe@demo.clientharbour.app", "Chloe Closer", "closer", 12),
        ]:
            u = db.query(User).filter(User.email == email).first() or User(
                email=email, full_name=name, role=role, password_hash=pw, default_commission_pct=Decimal(pct)
            )
            db.add(u)
            team[email.split("@")[0]] = u
        db.flush()
        setters = [team["sam"], team["sofia"]]
        closers = [team["carl"], team["chloe"]]
        sources = settings_store.get(db, "sources")
        reasons = settings_store.get(db, "loss_reasons")
        now = utcnow()
        today = now.date()

        for d in range(days, -1, -1):
            day = today - timedelta(days=d)
            if day.weekday() >= 5:
                continue
            for s in setters:
                dials = rnd.randint(30, 70)
                convs = int(dials * rnd.uniform(0.12, 0.22))
                db.add(SetterDaily(user_id=s.id, day=day, dials=dials, conversations=convs))

        for _ in range(int(days * 3.2)):
            created = now - timedelta(days=rnd.uniform(0, days), hours=rnd.uniform(0, 8))
            setter, closer = rnd.choice(setters), rnd.choice(closers)
            first, last = rnd.choice(FIRST), rnd.choice(LAST)
            lead = Lead(
                name=f"{first} {last}",
                company=rnd.choice(COMPANIES),
                email=f"{first}.{last}.{rnd.randint(1, 999)}@example.com".lower(),
                phone=f"+358 40 {rnd.randint(100, 999)} {rnd.randint(1000, 9999)}",
                source=rnd.choice(sources),
                setter_id=setter.id,
                closer_id=closer.id,
                created_at=created,
                setter_commission_pct=setter.default_commission_pct,
                closer_commission_pct=closer.default_commission_pct,
                custom_fields={},
            )
            if rnd.random() < 0.85:
                lead.first_contact_at = created + timedelta(minutes=rnd.choice([3, 8, 15, 30, 60, 180, 600]))
            db.add(lead)
            db.flush()
            age = (now - created).days

            if not lead.first_contact_at or rnd.random() < 0.3 or age < 1:
                lead.status = "new" if rnd.random() < 0.5 else "lost"
                if lead.status == "lost":
                    lead.loss_reason = rnd.choice(["Not Qualified", "Ghosted", "Timing"])
                    lead.lost_at = created + timedelta(days=1)
                    if lead.lost_at > now:
                        lead.status, lead.loss_reason, lead.lost_at = "new", None, None
                elif age > 5 and rnd.random() < 0.85:
                    # Old leads nobody reached end up ghosted, as they do in real life.
                    lead.status, lead.loss_reason = "lost", "Ghosted"
                    lead.lost_at = created + timedelta(days=rnd.randint(3, 5))
                continue

            booked = lead.first_contact_at + timedelta(hours=rnd.uniform(1, 30))
            meeting_at = booked + timedelta(days=rnd.choice([1, 1, 2, 2, 3, 4, 6, 8]), hours=rnd.uniform(0, 6))
            mt = Meeting(lead_id=lead.id, booked_at=booked, scheduled_for=meeting_at)
            db.add(mt)
            lead.last_touch_at = booked
            quoted = Decimal(rnd.choice([1500, 2000, 2500, 3000, 3000, 4000, 5000, 6000]))
            if meeting_at > now:
                lead.status = "proposal" if rnd.random() < 0.3 else "new"
                if lead.status == "proposal" or rnd.random() < 0.4:
                    lead.deal_value = quoted  # expected amount, as reps enter it in a CRM
                continue

            lag = (meeting_at - booked).days
            show_p = 0.82 - 0.05 * max(0, lag - 2)
            roll = rnd.random()
            if roll > show_p:
                mt.status = rnd.choice(["no_show", "no_show", "cancelled", "rescheduled_them", "dq"])
                if mt.status == "rescheduled_them" and meeting_at + timedelta(days=3) < now:
                    db.add(Meeting(lead_id=lead.id, booked_at=meeting_at,
                                   scheduled_for=meeting_at + timedelta(days=3), status="show"))
                else:
                    lead.status = "lost" if mt.status == "dq" else "follow_up"
                    if lead.status == "follow_up":
                        lead.deal_value = quoted
                    if lead.status == "lost":
                        lead.loss_reason, lead.lost_at = "Not Qualified", meeting_at
                    continue
            else:
                mt.status = "show"

            lead.offer_made = rnd.random() < 0.75
            if not lead.offer_made:
                lead.status, lead.loss_reason, lead.lost_at = "lost", "Not Qualified", meeting_at
                continue
            deal = Decimal(rnd.choice([1500, 2000, 2500, 3000, 3000, 4000, 5000, 6000]))
            outcome = rnd.random()
            close_day = meeting_at + timedelta(days=0 if outcome < 0.22 else rnd.randint(2, 14))
            if outcome < 0.38 and close_day <= now:
                lead.status, lead.deal_value, lead.won_at = "won", deal, close_day
                lead.sale_type = "one_call" if outcome < 0.22 else "follow_up"
                dep = (deal * Decimal("0.3")).quantize(Decimal("1"))
                db.add(Payment(lead_id=lead.id, kind="deposit", amount=dep, paid_on=close_day.date()))
                if rnd.random() < 0.75:
                    pay_day = close_day.date() + timedelta(days=rnd.randint(3, 25))
                    if pay_day <= today:
                        db.add(Payment(lead_id=lead.id, kind="payment", amount=deal - dep, paid_on=pay_day))
                        if rnd.random() < 0.06:
                            db.add(Payment(lead_id=lead.id, kind="refund", amount=deal * Decimal("0.5"),
                                           paid_on=pay_day + timedelta(days=5)))
                lead.last_touch_at = close_day
            elif outcome < 0.47:
                lead.status, lead.deal_value = "deposit", deal
                dep_day = min(close_day.date(), today)
                db.add(Payment(lead_id=lead.id, kind="deposit", amount=Decimal(500), paid_on=dep_day))
                lead.last_touch_at = datetime.combine(dep_day, datetime.min.time())
            elif outcome < 0.75:
                lead.status = rnd.choice(["follow_up", "follow_up", "meeting_follow_up"])
                lead.deal_value = deal
                lead.last_touch_at = meeting_at + timedelta(days=rnd.randint(0, 12))
                if lead.last_touch_at > now:
                    lead.last_touch_at = now - timedelta(days=1)
            else:
                lead.status, lead.lost_at = "lost", close_day if close_day <= now else meeting_at
                lead.loss_reason = rnd.choice(reasons[:5])
            db.add(Activity(lead_id=lead.id, user_id=closer.id, kind="call",
                            body="Discovery call held. Discussed goals, budget and timeline."))

        month = today.strftime("%Y-%m")
        if not db.query(Goal).filter(Goal.month == month, Goal.user_id.is_(None)).first():
            db.add(Goal(month=month, amount=Decimal(60000)))
            rep_quotas = {"carl": 30000, "chloe": 30000, "sam": 25000, "sofia": 25000}
            for key, amount in rep_quotas.items():
                rep = team[key]
                db.add(Goal(month=month, amount=Decimal(amount), user_id=rep.id))
        db.commit()
    print("Demo data created. Sign in as admin@demo.clientharbour.app / demo-password-123")


def main() -> None:
    p = argparse.ArgumentParser(prog="python -m app.cli")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("create-admin")
    a.add_argument("--email", required=True)
    a.add_argument("--name", required=True)
    a.add_argument("--password", help="Omit to be prompted (recommended)")
    d = sub.add_parser("seed-demo")
    d.add_argument("--days", type=int, default=90)
    args = p.parse_args()
    if args.cmd == "create-admin":
        create_admin(args.email, args.name, args.password)
    elif args.cmd == "seed-demo":
        seed_demo(args.days)


if __name__ == "__main__":
    main()
