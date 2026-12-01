import os
from pathlib import Path
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from dotenv import load_dotenv

# Always load backend/.env regardless of the working directory uvicorn is launched from
_ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(_ENV_PATH)

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL is not set. Configure the Supabase PostgreSQL connection string in backend/.env."
    )

if DATABASE_URL.startswith("sqlite"):
    raise RuntimeError(
        "SQLite is disabled. DATABASE_URL must point to Supabase PostgreSQL."
    )

# Hosting providers sometimes hand out postgres://, which SQLAlchemy 2 no longer accepts
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

if not DATABASE_URL.startswith("postgresql"):
    raise RuntimeError(
        "Unsupported DATABASE_URL scheme. Expected a PostgreSQL connection string."
    )

engine = create_engine(
    DATABASE_URL,
    connect_args={"sslmode": "require"},
    echo=False,
    pool_pre_ping=True,
    pool_recycle=300,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    """Dependency that provides a database session and closes it when done."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
