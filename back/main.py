import re
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

from sqlalchemy import func
from database import Base, engine, SessionLocal, get_db
from models import SceneObject, Book
import seed


# Guestbook fields match the form (title 100, author 80). Coordinates stay
# inside the scene (pillars sit at ±25).
TITLE_MAX = 100
AUTHOR_MAX = 80
MAX_BOOKS = 300
WORLD_LIMIT = 25.0
MAX_WRITE_BYTES = 4096

# Control chars, bidi overrides, and zero-width characters. Stored text is
# rendered as plain text; these only exist to scramble layout.
_UNSAFE_TEXT = re.compile(
    "["
    "\x00-\x1f\x7f"
    "\u200b-\u200f"
    "\u202a-\u202e"
    "\u2066-\u2069"
    "\ufeff"
    "]"
)


def plain_text(value: str) -> str:
    cleaned = _UNSAFE_TEXT.sub("", value)
    return re.sub(r"\s+", " ", cleaned).strip()


def client_ip(request: Request) -> str:
    """Visitor address. Nginx overwrites X-Real-IP, so it is not the client header."""
    real_ip = request.headers.get("x-real-ip", "").split(",")[0].strip()
    if real_ip:
        return real_ip
    return get_remote_address(request)


limiter = Limiter(key_func=client_ip)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed.run(db)
    finally:
        db.close()
    yield


app = FastAPI(lifespan=lifespan)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.middleware("http")
async def cap_write_body(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH"}:
        raw_length = request.headers.get("content-length")
        if raw_length is not None:
            try:
                size = int(raw_length)
            except ValueError:
                return JSONResponse({"detail": "Invalid Content-Length"}, status_code=400)
            if size > MAX_WRITE_BYTES:
                return JSONResponse({"detail": "Payload too large"}, status_code=413)
    return await call_next(request)


class SceneObjectOut(BaseModel):
    id: int
    label: str
    geometry: str
    color: str
    x: float
    y: float
    z: float
    movable: bool
    face: str
    model_url: str | None = None
    path:      str | None = None
    rx:        float | None = 0.0
    ry:        float | None = 0.0
    rz:        float | None = 0.0
    subtitle:  str | None = None
    model_config = {"from_attributes": True, "protected_namespaces": ()}


class SceneObjectMove(BaseModel):
    x: float = Field(ge=-WORLD_LIMIT, le=WORLD_LIMIT, allow_inf_nan=False)
    z: float = Field(ge=-WORLD_LIMIT, le=WORLD_LIMIT, allow_inf_nan=False)


class BookIn(BaseModel):
    title: str = Field(min_length=1, max_length=TITLE_MAX)
    author: str = Field(default="", max_length=AUTHOR_MAX)

    @field_validator("title", "author", mode="before")
    @classmethod
    def clean(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        return plain_text(value)


class BookOut(BaseModel):
    id: int
    title: str
    author: str = ""
    votes: int
    model_config = {"from_attributes": True}

    @field_validator("title", mode="before")
    @classmethod
    def clean_title(cls, value: object) -> str:
        return plain_text("" if value is None else str(value))[:TITLE_MAX]

    @field_validator("author", mode="before")
    @classmethod
    def clean_author(cls, value: object) -> str:
        return plain_text("" if value is None else str(value))[:AUTHOR_MAX]


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/objects", response_model=list[SceneObjectOut])
def list_objects(face: str = "top", db: Session = Depends(get_db)):
    return db.query(SceneObject).filter(SceneObject.face == face).all()


@app.patch("/api/objects/{object_id}/position", response_model=SceneObjectOut)
@limiter.limit("300/minute")
def move_object(
    object_id: int,
    payload: SceneObjectMove,
    request: Request,
    db: Session = Depends(get_db),
):
    obj = db.get(SceneObject, object_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Object not found")
    if not obj.movable:
        raise HTTPException(status_code=403, detail="Object cannot be moved")
    obj.x = payload.x
    obj.z = payload.z
    db.commit()
    db.refresh(obj)
    return obj


@app.get("/api/books", response_model=list[BookOut])
def list_books(db: Session = Depends(get_db)):
    return db.query(Book).order_by(Book.votes.desc()).limit(20).all()


@app.post("/api/books", response_model=BookOut, status_code=201)
@limiter.limit("40/hour")
@limiter.limit("5/minute")
def recommend_book(request: Request, payload: BookIn, db: Session = Depends(get_db)):
    title = payload.title
    author = payload.author
    existing = db.query(Book).filter(func.lower(Book.title) == title.lower()).first()
    if existing:
        existing.votes += 1
        db.commit()
        db.refresh(existing)
        return existing
    count = db.query(func.count(Book.id)).scalar() or 0
    if count >= MAX_BOOKS:
        raise HTTPException(status_code=409, detail="Recommendation list is full")
    book = Book(title=title, author=author)
    db.add(book)
    db.commit()
    db.refresh(book)
    return book
