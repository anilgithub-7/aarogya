"""
Build the Aarogya guide PDF.

    python docs/build_guide.py

Needs reportlab. The screenshots it embeds live in docs/screenshots.

Two audiences in one document: Part 1 is for whoever has to build, run or
change the system; Parts 2 and 3 are for whoever has to use it on a shift.
"""

import datetime as dt
import os

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.platypus import (
    BaseDocTemplate,
    Flowable,
    Frame,
    Image,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

DATE = dt.date.today().strftime("%d %B %Y")
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "screenshots")
OUT = os.path.join(HERE, "Aarogya-Guide.pdf")

# The product palette, so the document and the product agree.
VIOLET = colors.HexColor("#6938ef")
VIOLET_DEEP = colors.HexColor("#4c1d95")
FUCHSIA = colors.HexColor("#d61f9c")
INK = colors.HexColor("#15122b")
INK_2 = colors.HexColor("#4c4766")
INK_3 = colors.HexColor("#7d7898")
LINE = colors.HexColor("#e7e4f2")
SOFT = colors.HexColor("#f4f3fa")
SOFT_2 = colors.HexColor("#faf9fe")
CODE_BG = colors.HexColor("#f5f3fb")

PAGE_W, PAGE_H = A4
MARGIN = 20 * mm
CONTENT_W = PAGE_W - 2 * MARGIN

ss = getSampleStyleSheet()


def style(name, **kw):
    base = kw.pop("parent", ss["BodyText"])
    return ParagraphStyle(name, parent=base, **kw)


BODY = style(
    "body", fontName="Helvetica", fontSize=9.6, leading=14.6, textColor=INK_2,
    spaceAfter=7, alignment=TA_LEFT,
)
LEAD = style(
    "lead", parent=BODY, fontSize=11, leading=16.5, textColor=INK, spaceAfter=10,
)
H1 = style(
    "h1", fontName="Helvetica-Bold", fontSize=22, leading=26, textColor=INK,
    spaceBefore=0, spaceAfter=3,
)
H2 = style(
    "h2", fontName="Helvetica-Bold", fontSize=14.5, leading=19, textColor=INK,
    spaceBefore=16, spaceAfter=5, keepWithNext=1,
)
H3 = style(
    "h3", fontName="Helvetica-Bold", fontSize=11, leading=15, textColor=VIOLET_DEEP,
    spaceBefore=11, spaceAfter=3, keepWithNext=1,
)
EYEBROW = style(
    "eyebrow", fontName="Helvetica-Bold", fontSize=8, leading=11, textColor=VIOLET,
    spaceAfter=2,
)
CAPTION = style(
    "caption", fontName="Helvetica-Oblique", fontSize=8.3, leading=11.5,
    textColor=INK_3, spaceBefore=4, spaceAfter=12, alignment=TA_CENTER,
)
CODE = style(
    "code", fontName="Courier", fontSize=8.3, leading=12.4, textColor=INK,
    spaceBefore=2, spaceAfter=2,
)
CELL = style("cell", parent=BODY, fontSize=8.8, leading=12.4, spaceAfter=0)
CELL_B = style("cellb", parent=CELL, fontName="Helvetica-Bold", textColor=INK)
CELL_C = style("cellc", parent=CELL, fontName="Courier", fontSize=8.1)
NOTE = style("note", parent=BODY, fontSize=9, leading=13.4, spaceAfter=0)


def P(text, s=BODY):
    return Paragraph(text, s)


def bullets(items, s=BODY):
    """A bulleted list that keeps hanging indentation."""
    out = []
    bs = ParagraphStyle(
        "b" + s.name, parent=s, leftIndent=11, bulletIndent=1, spaceAfter=4
    )
    for item in items:
        out.append(Paragraph(item, bs, bulletText="\u2022"))
    return out


def code_block(lines, width=CONTENT_W):
    """A shaded, monospaced block. Each line is its own row so it never wraps."""
    rows = [[Paragraph(ln.replace(" ", "&nbsp;") or "&nbsp;", CODE)] for ln in lines]
    t = Table(rows, colWidths=[width])
    t.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), CODE_BG),
            ("BOX", (0, 0), (-1, -1), 0.6, LINE),
            ("LEFTPADDING", (0, 0), (-1, -1), 9),
            ("RIGHTPADDING", (0, 0), (-1, -1), 9),
            ("TOPPADDING", (0, 0), (-1, -1), 1.2),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 1.2),
            ("TOPPADDING", (0, 0), (-1, 0), 8),
            ("BOTTOMPADDING", (0, -1), (-1, -1), 8),
        ])
    )
    # Splitting a diagram or a command sequence over a page boundary makes it
    # unreadable, so it moves whole to the next page instead.
    return KeepTogether(t)


def table(header, rows, widths, zebra=True):
    headless = header is None
    if headless:
        header = [""] * len(widths)
    data = [[Paragraph(h, CELL_B) for h in header]]
    for row in rows:
        data.append([
            Paragraph(c, CELL_C if c.startswith("`") and c.endswith("`") else CELL)
            if isinstance(c, str) else c
            for c in [x.strip("`") if isinstance(x, str) and x.startswith("`") else x
                      for x in row]
        ])
    # Rebuild honestly: backticks mark monospace cells.
    data = [[Paragraph(h, CELL_B) for h in header]]
    for row in rows:
        cells = []
        for c in row:
            if isinstance(c, str) and c.startswith("`") and c.endswith("`"):
                cells.append(Paragraph(c[1:-1], CELL_C))
            else:
                cells.append(Paragraph(str(c), CELL))
        data.append(cells)

    if headless:
        data = data[1:]
    t = Table(data, colWidths=widths, repeatRows=0 if headless else 1,
              hAlign="LEFT")
    cmds = [
        ("LINEBELOW", (0, 0), (-1, -2), 0.4, LINE),
        ("BOX", (0, 0), (-1, -1), 0.6, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 5.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5.5),
    ]
    if not headless:
        cmds += [
            ("BACKGROUND", (0, 0), (-1, 0), SOFT),
            ("LINEBELOW", (0, 0), (-1, 0), 0.9, VIOLET),
        ]
    if zebra:
        for i in range(0 if headless else 2, len(data), 2):
            cmds.append(("BACKGROUND", (0, i), (-1, i), SOFT_2))
    t.setStyle(TableStyle(cmds))
    return t


def callout(title, text, tone=VIOLET):
    inner = [
        Paragraph(title, style("ct", parent=NOTE, fontName="Helvetica-Bold",
                               textColor=tone, spaceAfter=3)),
        Paragraph(text, NOTE),
    ]
    t = Table([[inner]], colWidths=[CONTENT_W])
    t.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), SOFT),
            ("LINEBEFORE", (0, 0), (0, -1), 2.4, tone),
            ("BOX", (0, 0), (-1, -1), 0.5, LINE),
            ("LEFTPADDING", (0, 0), (-1, -1), 11),
            ("RIGHTPADDING", (0, 0), (-1, -1), 11),
            ("TOPPADDING", (0, 0), (-1, -1), 9),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
        ])
    )
    return t


def shot(name, caption, width=CONTENT_W * 0.84):
    """A screenshot, scaled to the text column, with a hairline frame."""
    path = os.path.join(SHOTS, name)
    reader = ImageReader(path)
    iw, ih = reader.getSize()
    h = width * ih / iw
    img = Image(path, width=width, height=h)
    framed = Table([[img]], colWidths=[width])
    framed.setStyle(
        TableStyle([
            ("BOX", (0, 0), (-1, -1), 0.7, LINE),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ("TOPPADDING", (0, 0), (-1, -1), 0),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ])
    )
    framed.hAlign = "CENTER"
    return [KeepTogether([framed, Paragraph(caption, CAPTION)])]


def steps(items):
    """Numbered steps, as a table so the numbers stay in their own column."""
    rows = []
    for i, text in enumerate(items, start=1):
        num = Paragraph(
            f"{i}",
            style("num", parent=CELL, fontName="Helvetica-Bold", textColor=VIOLET,
                  alignment=TA_CENTER),
        )
        rows.append([num, Paragraph(text, CELL)])
    t = Table(rows, colWidths=[9 * mm, CONTENT_W - 9 * mm], hAlign="LEFT")
    t.setStyle(
        TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (0, -1), 0),
            ("LEFTPADDING", (1, 0), (1, -1), 2),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ])
    )
    return t


# --------------------------------------------------------------------------
# page furniture
# --------------------------------------------------------------------------

def logo_mark(canvas, x, y, size, inverse=False):
    """
    The brand squircle and its monogram, drawn rather than imported.

    The fill is a real linear gradient clipped to the rounded rectangle. An
    earlier version faked it with a second translucent rectangle, which at
    cover size read as two stacked squares rather than one mark.
    """
    canvas.saveState()
    if inverse:
        # On the cover the mark sits on the brand gradient itself, where a
        # gradient tile would disappear into the background. White carries it.
        canvas.setFillColor(colors.white)
        canvas.roundRect(x, y, size, size, size * 0.28, stroke=0, fill=1)
    else:
        path = canvas.beginPath()
        path.roundRect(x, y, size, size, size * 0.28)
        canvas.clipPath(path, stroke=0, fill=0)
        canvas.linearGradient(
            x, y + size, x + size, y,
            (VIOLET, FUCHSIA),
            positions=(0.0, 1.0),
            extend=True,
        )
    canvas.restoreState()

    canvas.saveState()
    canvas.setStrokeColor(VIOLET if inverse else colors.white)
    canvas.setLineWidth(size * 0.105)
    canvas.setLineCap(1)
    canvas.setLineJoin(1)
    p = canvas.beginPath()
    p.moveTo(x + size * 0.29, y + size * 0.28)
    p.lineTo(x + size * 0.50, y + size * 0.73)
    p.lineTo(x + size * 0.71, y + size * 0.28)
    canvas.drawPath(p, stroke=1, fill=0)
    canvas.setLineWidth(size * 0.085)
    canvas.line(x + size * 0.385, y + size * 0.445,
                x + size * 0.615, y + size * 0.445)
    canvas.restoreState()


class LogoFlowable(Flowable):
    """The brand mark, drawn rather than imported, so there is no asset to lose."""

    def __init__(self, size, inverse=False):
        super().__init__()
        self.size = size
        self.inverse = inverse
        self.width = size
        self.height = size

    def draw(self):
        logo_mark(self.canv, 0, 0, self.size, inverse=self.inverse)


def cover_page(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(colors.HexColor("#faf9fe"))
    canvas.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)
    # A soft band of brand colour, stepped so it reads as a wash in print.
    bands = 150
    top = PAGE_H
    band_h = (PAGE_H * 0.42) / bands
    for i in range(bands):
        t = i / bands
        canvas.setFillColorRGB(
            0.412 + (0.839 - 0.412) * t,
            0.220 + (0.122 - 0.220) * t,
            0.937 + (0.612 - 0.937) * t,
        )
        canvas.rect(0, top - (i + 1) * band_h, PAGE_W, band_h + 0.6,
                    stroke=0, fill=1)
    canvas.restoreState()


def later_pages(canvas, doc):
    canvas.saveState()

    # running head
    logo_mark(canvas, MARGIN, PAGE_H - MARGIN + 3.0 * mm, 5.2 * mm)
    canvas.setFont("Helvetica-Bold", 8.2)
    canvas.setFillColor(INK)
    canvas.drawString(MARGIN + 7.2 * mm, PAGE_H - MARGIN + 4.6 * mm, "Aarogya")
    canvas.setFont("Helvetica", 8.2)
    canvas.setFillColor(INK_3)
    canvas.drawRightString(
        PAGE_W - MARGIN, PAGE_H - MARGIN + 4.6 * mm,
        getattr(doc, "section_name", "Guide"),
    )
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.6)
    canvas.line(MARGIN, PAGE_H - MARGIN + 2.0 * mm,
                PAGE_W - MARGIN, PAGE_H - MARGIN + 2.0 * mm)

    # foot
    canvas.setStrokeColor(LINE)
    canvas.line(MARGIN, MARGIN - 5 * mm, PAGE_W - MARGIN, MARGIN - 5 * mm)
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(INK_3)
    canvas.drawString(MARGIN, MARGIN - 9.5 * mm,
                      "Aarogya - appointments and live queues")
    canvas.setFont("Helvetica-Bold", 8)
    canvas.setFillColor(VIOLET)
    canvas.drawRightString(PAGE_W - MARGIN, MARGIN - 9.5 * mm, str(doc.page))
    canvas.restoreState()


class Guide(BaseDocTemplate):
    """Carries the current section name into the running head."""

    section_name = "Guide"

    def afterFlowable(self, flowable):
        if isinstance(flowable, Paragraph) and flowable.style.name == "h1":
            self.section_name = flowable.getPlainText()


def build():
    doc = Guide(
        OUT, pagesize=A4,
        leftMargin=MARGIN, rightMargin=MARGIN,
        topMargin=MARGIN, bottomMargin=MARGIN + 4 * mm,
        title="Aarogya - Build and Use Guide",
        author="Aarogya",
        subject="Hospital appointment and queue management system",
    )
    frame = Frame(MARGIN, MARGIN + 4 * mm, CONTENT_W,
                  PAGE_H - MARGIN - (MARGIN + 4 * mm), id="main")
    doc.addPageTemplates([
        PageTemplate(id="cover", frames=[frame], onPage=cover_page),
        PageTemplate(id="body", frames=[frame], onPageEnd=later_pages),
    ])
    doc.build(story())


# --------------------------------------------------------------------------
# content
# --------------------------------------------------------------------------

def story():
    s = []

    # ---------------- cover ----------------
    s.append(Spacer(1, 24 * mm))
    s.append(LogoFlowable(16 * mm, inverse=True))
    s.append(Spacer(1, 7 * mm))
    s.append(Paragraph(
        "Aarogya",
        style("covertitle", fontName="Helvetica-Bold", fontSize=46, leading=50,
              textColor=colors.white, spaceAfter=4),
    ))
    s.append(Paragraph(
        "Hospital appointments and live queues",
        style("coversub", fontName="Helvetica", fontSize=15, leading=21,
              textColor=colors.Color(1, 1, 1, 0.92), spaceAfter=0),
    ))
    s.append(Spacer(1, 52 * mm))
    s.append(Paragraph(
        "Build and use guide",
        style("coverk", fontName="Helvetica-Bold", fontSize=20, leading=25,
              textColor=INK, spaceAfter=7),
    ))
    s.append(Paragraph(
        "How the system is put together, how to get it running, and what each "
        "person who works with it needs to do - the patient at home, the "
        "receptionist at the desk, the doctor in the room and the administrator "
        "who keeps it all configured.",
        style("coverlead", parent=LEAD, fontSize=11.5, leading=17),
    ))
    s.append(Spacer(1, 10 * mm))
    s.append(table(
        None,
        [
            ["Document", "Build and use guide, version 1.0"],
            ["System", "Django 6.1 + Django REST Framework, React 19 + TypeScript"],
            ["Covers", "Architecture, local setup, deployment, and all five roles"],
            ["Reader", "Developers setting it up; staff and patients using it"],
            ["Issued", DATE],
        ],
        [34 * mm, CONTENT_W - 34 * mm],
        zebra=True,
    ))
    s.append(NextPageTemplate("body"))
    s.append(PageBreak())

    # ---------------- contents ----------------
    s.append(P("Contents", H1))
    s.append(P("What is in this guide and where.", BODY))
    s.append(Spacer(1, 4))
    s.append(table(
        ["Part", "What it covers", "Who it is for"],
        [
            ["1. What Aarogya is",
             "The problem it solves and the five kinds of people who use it",
             "Everyone"],
            ["2. How it is built",
             "Stack, architecture, the Django apps, the decisions that shaped "
             "it, the front end and the design system",
             "Developers"],
            ["3. Getting it running",
             "A zero-install local run, Docker, configuration and demo accounts",
             "Developers, IT"],
            ["4. Using it, role by role",
             "Step-by-step walkthroughs with screenshots for patient, waiting "
             "room, front desk, doctor and administrator",
             "All staff and patients"],
            ["5. Rules worth knowing",
             "Tokens, priority, no-shows and what the system refuses to do",
             "All staff"],
            ["6. Reference",
             "Routes, the API, and the checks the project must pass",
             "Developers"],
        ],
        [40 * mm, CONTENT_W - 40 * mm - 30 * mm, 30 * mm],
    ))
    s.append(PageBreak())

    # ---------------- part 1 ----------------
    s.append(P("PART ONE", EYEBROW))
    s.append(P("What Aarogya is", H1))
    s.append(P(
        "Aarogya does two jobs that hospitals usually do with two different "
        "systems, or with none. It lets a patient book a slot with a named "
        "doctor, and it runs the live queue in the waiting room on the day.",
        LEAD,
    ))
    s.append(P(
        "The two halves are joined. Booking an appointment does not issue a "
        "token; checking in at the desk does. That is deliberate: a token is a "
        "claim on the next few minutes of a doctor's time, and it should only "
        "exist once the patient is physically in the building. Everything "
        "downstream - the board on the wall, the doctor's list, the wait "
        "estimate on a patient's phone - reads from that one queue.",
    ))

    s.append(P("The problem it is aimed at", H2))
    s.append(P(
        "A waiting room where nobody knows how long they have left produces the "
        "same three behaviours everywhere: people queue at the reception "
        "counter to ask, people leave and lose their place, and staff spend the "
        "morning answering the same question. Aarogya removes the reason to "
        "ask. The board shows who is being seen now, the patient's phone shows "
        "their position, and both come from the same data the doctor is "
        "working from.",
    ))

    s.extend(shot("p-landing.png",
                  "The public landing page. Everything a visitor needs is "
                  "reachable without an account, including the live boards."))

    s.append(P("The five roles", H2))
    s.append(table(
        ["Role", "What they do", "Where they work"],
        [
            ["Patient", "Books a slot, checks their place in the queue, gets "
                        "notified when their turn is near", "Phone or laptop"],
            ["Receptionist", "Checks patients in, registers walk-ins, reorders "
                             "and recalls the queue", "Front desk"],
            ["Nurse", "The same front-desk tools; typically triage and priority",
             "Front desk or ward"],
            ["Doctor", "Calls the next patient, runs the consultation, keeps "
                       "their own clinic hours", "Consulting room"],
            ["Administrator", "Departments, rooms, doctors, staff accounts, and "
                              "the audit log", "Office"],
        ],
        [28 * mm, CONTENT_W - 28 * mm - 36 * mm, 36 * mm],
    ))
    s.append(Spacer(1, 6))
    s.append(callout(
        "A sixth surface with no user",
        "The waiting-room display board needs no sign-in and nobody touches it. "
        "It is opened once on a screen in the waiting area and left running. "
        "Because it is public it shows shortened names - 'Lakshmi P.', never a "
        "full record.",
    ))

    s.append(PageBreak())

    # ---------------- part 2 ----------------
    s.append(P("PART TWO", EYEBROW))
    s.append(P("How it is built", H1))
    s.append(P(
        "A Django REST API with a websocket channel, and a separate React "
        "single-page front end that talks to it. The two are independent "
        "deployables; in development a proxy puts them on one origin so "
        "cookies, CORS and the websocket upgrade behave the way they will in "
        "production.",
        LEAD,
    ))

    s.append(P("The stack", H2))
    s.append(table(
        ["Layer", "Choice", "Why this one"],
        [
            ["API", "`Django 6.1` + `djangorestframework`",
             "The domain is relational and transactional. Django's ORM, "
             "migrations and admin carry a lot of it for free."],
            ["Realtime", "`Django Channels` + `Daphne`",
             "One ASGI process serves both HTTP and websockets, so there is no "
             "second service to deploy or keep in step."],
            ["Auth", "`simplejwt` with rotation and blacklist",
             "Stateless access tokens suit an SPA; rotation plus a blacklist "
             "means a stolen refresh token can be revoked."],
            ["Schema", "`drf-spectacular`",
             "The OpenAPI document is generated from the code, so the front "
             "end's types cannot drift from the server."],
            ["Background", "`Celery` + `beat`",
             "Reminders and no-show sweeps. Every task is also a management "
             "command, so a small deployment can use cron instead."],
            ["Front end", "`React 19` + `TypeScript` (strict) + `Vite`",
             "Strict mode is on, and the build fails on a type error."],
            ["Server state", "`TanStack Query v5`",
             "Caching, refetching and invalidation are the whole problem on a "
             "live queue. Nothing from the server is kept in a store."],
            ["Client state", "`Zustand`",
             "Only two things are genuinely client state: who is signed in, "
             "and the theme and sidebar preferences."],
            ["Styling", "`Tailwind CSS v4` with CSS custom properties",
             "One token layer drives both themes; the chart colours are read "
             "from the same variables."],
            ["Database", "`PostgreSQL`, with a `SQLite` fallback",
             "Postgres in production; SQLite so the project runs with nothing "
             "installed."],
        ],
        [24 * mm, 42 * mm, CONTENT_W - 66 * mm],
    ))

    s.append(P("The path of a request", H2))
    s.append(P(
        "Two paths, and the second is the one worth understanding.",
    ))
    s.append(P("An ordinary read or write", H3))
    s.append(code_block([
        "browser  ->  /api/v1/...  ->  DRF view  ->  service function",
        "                                  |              |",
        "                            permissions     state machine",
        "                                             + transaction",
    ]))
    s.append(Spacer(1, 6))
    s.append(P("A live update", H3))
    s.append(code_block([
        "a service commits a change",
        "      |",
        "      +--> broadcasts 'something changed in queue X'",
        "                 |",
        "           browser socket receives it",
        "                 |",
        "           React Query invalidates that key and refetches",
        "                 |",
        "           the component re-renders from the fetched truth",
    ]))
    s.append(Spacer(1, 4))
    s.append(callout(
        "Why the socket does not carry the data",
        "The socket says only that something changed; the browser then asks the "
        "API what the state now is. A message that carried the new state would "
        "have to be merged into the cache, and a dropped or out-of-order "
        "message would leave the screen quietly wrong. Refetching cannot drift. "
        "It also means the fallback is trivial: when the socket is down the "
        "same queries poll on a timer, and the screen says so.",
    ))

    s.append(P("The Django apps", H2))
    s.append(P(
        "Each app owns its own models, serializers, views and service layer. "
        "Views do not contain business rules; they check permissions, validate "
        "input and call a service.",
    ))
    s.append(table(
        ["App", "What it owns"],
        [
            ["`accounts`", "Users and the four profile types. A custom user "
                           "model keyed on email, with a role field."],
            ["`catalog`", "Hospitals, departments and rooms - the physical and "
                          "organisational structure."],
            ["`scheduling`", "Clinic windows, time off, and the availability "
                             "engine that turns them into bookable slots."],
            ["`appointments`", "Bookings and their lifecycle: pending, "
                               "confirmed, checked in, in progress, completed, "
                               "cancelled, no-show."],
            ["`queues`", "Tokens, the calling order, the consultation "
                         "lifecycle, the board, and the websocket consumers."],
            ["`notifications`", "In-app, email and SMS messages, with "
                                "per-channel preferences and quiet hours."],
            ["`dashboard`", "Read-only aggregates for the overview screens. No "
                            "writes, so it can be cached or moved to a replica."],
            ["`core`", "The shared base: timestamped and soft-delete models, "
                       "the state machines, the error envelope, the audit log "
                       "and the realtime helpers."],
        ],
        [28 * mm, CONTENT_W - 28 * mm],
    ))

    s.append(P("Seven decisions that shaped the system", H2))

    s.append(P("1. Business rules live in services, not views", H3))
    s.append(P(
        "Every meaningful change goes through a function in a service module - "
        "`book`, `check_in`, `call_next`, `start_consultation`, `complete`. A "
        "view's job is to decide whether the caller is allowed in and to hand "
        "over validated input. The payoff is that the same rule applies whether "
        "the change came from the API, a management command or the seeder.",
    ))

    s.append(P("2. The state machines are written down", H3))
    s.append(P(
        "Appointments and queue entries each have a small set of legal "
        "transitions, declared in one place in `apps/core/transitions.py` and "
        "enforced on every change. A token cannot jump from waiting to "
        "completed: completing someone who was never called is a data error, "
        "and the system refuses it rather than recording it.",
    ))

    s.append(P("3. Two patients can never get the same token", H3))
    s.append(P(
        "Token numbers come from a per-department, per-day counter row. Issuing "
        "a token takes a `select_for_update` lock on that row inside a "
        "transaction, so two receptionists checking people in at the same "
        "moment are serialised. A database unique constraint sits behind the "
        "lock as a second line of defence - if the application logic were ever "
        "wrong, the database would still refuse the duplicate.",
    ))

    s.append(P("4. Wait estimates come from measured pace", H3))
    s.append(P(
        "A nominal twenty-minute slot tells you nothing about today. The "
        "estimate uses the median length of that doctor's recent completed "
        "consultations, and only once there are at least three samples to take "
        "a median from; before that it falls back to the configured slot "
        "length. Medians, not means, because one very long consultation should "
        "not move everybody's estimate.",
    ))

    s.append(P("5. Tokens never renumber", H3))
    s.append(P(
        "Raising someone's priority moves them up the calling order; it does "
        "not change their number. The slip in a patient's hand and the number "
        "on the wall must agree all day, or people stop trusting both. The "
        "ordering is a separate concern from the identifier.",
    ))

    s.append(P("6. Authorisation is narrower than 'staff'", H3))
    s.append(P(
        "Reception can call, recall, skip, reorder and release a queue entry. "
        "Starting and finishing a consultation is the doctor's alone, because "
        "those two actions are what the consultation record and the measured "
        "pace are built from. Administrators are allowed through for "
        "corrections. This is enforced by the server on every request; the "
        "role lists in the front-end router only keep people from being shown "
        "a page whose every call would fail.",
    ))

    s.append(P("7. One error envelope", H3))
    s.append(P(
        "Every failure - validation, permission, a refused state transition - "
        "comes back in the same shape, with a human-readable `detail` and a "
        "`field_errors` map. The front end has one function that reads it and "
        "one that maps field errors back onto the form that caused them.",
    ))
    s.append(PageBreak())

    s.append(P("The front end", H2))
    s.append(P(
        "The architecture is mostly a single rule about where state lives.",
    ))
    s.extend(bullets([
        "<b>Anything the server knows is held by TanStack Query</b>, never "
        "copied into a store or into component state. Copying it is how two "
        "parts of a screen come to disagree.",
        "<b>Zustand holds only what the server does not know</b>: the signed-in "
        "user and the tokens, the theme, and whether the mobile sidebar is "
        "open.",
        "<b>Derived values are derived, not stored.</b> Where an effect would "
        "have copied one piece of state into another, the value is computed "
        "during render instead.",
        "<b>Forms use react-hook-form with zod schemas</b>, and server-side "
        "field errors are pushed back onto the matching inputs.",
        "<b>Routes are code-split.</b> The charting library is heavy and only "
        "the admin overview needs it, so a patient never downloads it.",
    ]))

    s.append(P("The design system", H2))
    s.append(P(
        "Colour is assigned by the job it does, and the three jobs are kept "
        "apart so that no colour ever means two things at once.",
    ))
    s.append(table(
        ["Job", "Palette", "Rule"],
        [
            ["Brand", "Violet `#6938ef`, with fuchsia only in gradients",
             "Chrome and emphasis. Never used for data, never for status."],
            ["Status", "Good, warning, serious, critical",
             "Reserved. Always paired with an icon and a word, never colour "
             "alone."],
            ["Series", "Blue, orange, green, amber - a fixed order",
             "Charts only. Assigned by entity, never by rank, so filtering a "
             "chart does not repaint the survivors."],
        ],
        [22 * mm, 48 * mm, CONTENT_W - 70 * mm],
    ))
    s.append(Spacer(1, 5))
    s.append(P(
        "Both chart palettes were checked with a validator rather than by eye: "
        "lightness band, chroma floor, colour-blind separation between adjacent "
        "pairs, normal-vision separation, and contrast against the chart "
        "surface - in light mode and again in dark mode against the dark "
        "surface, because a dark theme is a separate set of choices and not an "
        "automatic inversion. The sequential ramp is additionally checked for "
        "monotone lightness and visible gaps between steps.",
    ))
    s.append(Spacer(1, 3))
    s.append(callout(
        "Why the brand colour is violet",
        "Not taste - a systems argument. The chart series are blue, orange, "
        "green and amber, and no status colour is a cool violet. That leaves "
        "violet free to mean 'this is the product speaking' and nothing else, "
        "so a violet element can never be mistaken for a data series or a "
        "state. The contrasts were computed: white on the violet is 6.15:1, "
        "and the dark-mode pairing is 6.82:1.",
    ))
    s.append(Spacer(1, 4))
    s.append(P(
        "Every chart carries a table view as well, reachable from a toggle in "
        "its header. That is not a nicety: one of the light-mode contrast "
        "checks comes back as a warning, and the rule is that a contrast "
        "warning obliges visible relief rather than being waved through.",
    ))
    s.append(PageBreak())

    # ---------------- part 3 ----------------
    s.append(P("PART THREE", EYEBROW))
    s.append(P("Getting it running", H1))
    s.append(P(
        "Three ways, from least to most infrastructure. The first needs nothing "
        "but Python and Node.",
        LEAD,
    ))

    s.append(P("Option A - local, with nothing to install", H2))
    s.append(P(
        "The settings fall back to SQLite and an in-memory channel layer when "
        "no database or Redis URL is configured, so this works on a bare "
        "machine. Two terminals.",
    ))
    s.append(P("Terminal one - the API:", H3))
    s.append(code_block([
        "cd backend",
        "python -m venv ../venv",
        "../venv/Scripts/activate        # Windows",
        "source ../venv/bin/activate     # macOS or Linux",
        "pip install -r requirements/dev.txt",
        "cp .env.example .env",
        "python manage.py migrate",
        "python manage.py seed_demo      # a hospital with history and a live queue",
        "python manage.py runserver 8000",
    ]))
    s.append(P("Terminal two - the front end:", H3))
    s.append(code_block([
        "cd frontend",
        "npm install",
        "npm run dev",
    ]))
    s.append(Spacer(1, 4))
    s.append(P(
        "Open <b>http://localhost:5173</b>. The dev server proxies "
        "<font face='Courier'>/api</font> and "
        "<font face='Courier'>/ws</font> through to port 8000, so both halves "
        "sit on one origin.",
    ))
    s.append(Spacer(1, 3))
    s.append(callout(
        "If the port is busy",
        "Vite will take the next free port and print it - 5174, and so on. Vite "
        "also takes a lock per project, so a second "
        "<font face='Courier'>npm run dev</font> against the same folder is "
        "refused with a 'command-lock' error naming the process that holds it. "
        "Stop that one first.",
    ))

    s.append(P("Option B - Docker, the whole stack", H2))
    s.append(P(
        "Postgres, Redis, the API under Daphne, a Celery worker, the beat "
        "scheduler and the built front end behind nginx - one command.",
    ))
    s.append(code_block([
        "cd infra",
        "cp .env.example .env            # set SECRET_KEY and the passwords",
        "docker compose up --build",
        "",
        "docker compose exec api python manage.py seed_demo",
    ]))
    s.append(Spacer(1, 4))
    s.append(P(
        "nginx serves the single-page app and proxies the API and websocket on "
        "the same origin, which is what the development proxy was imitating.",
    ))

    s.append(P("Option C - Postgres and Redis, no containers", H2))
    s.append(P(
        "Set the two URLs in <font face='Courier'>backend/.env</font> and the "
        "same code uses them. Nothing else changes.",
    ))
    s.append(code_block([
        "DATABASE_URL=postgres://aarogya:secret@localhost:5432/aarogya",
        "REDIS_URL=redis://localhost:6379/0",
    ]))

    s.append(P("Configuration", H2))
    s.append(P(
        "Settings are read from the environment. These are the ones that "
        "matter; the rest have working defaults.",
    ))
    s.append(table(
        ["Variable", "Default", "What it does"],
        [
            ["`SECRET_KEY`", "none", "Required in production. The deployment "
                                     "refuses to start without a real one."],
            ["`DEBUG`", "`False`", "Never true on a server."],
            ["`ALLOWED_HOSTS`", "`localhost`", "Comma-separated hostnames."],
            ["`DATABASE_URL`", "SQLite file", "Set it and Postgres is used."],
            ["`REDIS_URL`", "in-memory", "Set it and Channels and Celery use "
                                         "Redis. Required for more than one "
                                         "process."],
            ["`CORS_ALLOWED_ORIGINS`", "dev ports", "Only needed when the front "
                                                    "end is on another origin."],
            ["`FRONTEND_URL`", "`http://localhost:5173`",
             "Used to build links in emails."],
            ["`TIME_ZONE`", "`Asia/Kathmandu`", "Clinic hours and day "
                                                "boundaries are local time."],
            ["`EMAIL_BACKEND`", "console", "Prints mail to the log in "
                                           "development."],
            ["`SMS_BACKEND`", "console", "Same, for text messages."],
        ],
        [40 * mm, 30 * mm, CONTENT_W - 70 * mm],
    ))

    s.append(P("Demo accounts", H2))
    s.append(P(
        "<font face='Courier'>seed_demo</font> builds six departments, eight "
        "doctors with real clinic hours, fifteen patients, several weeks of "
        "completed history and a live queue for today. Every account uses the "
        "password <b>aarogya123</b>.",
    ))
    s.extend(shot("p-login.png",
                  "The sign-in screen lists the demo accounts, so nobody has "
                  "to go looking for them.", width=CONTENT_W * 0.78))
    s.append(table(
        ["Role", "Email", "What to look at"],
        [
            ["Administrator", "`admin@aarogya.local`",
             "The overview, with charts drawn from the seeded history"],
            ["Doctor", "`aarav.sharma@aarogya.local`",
             "The consultation console"],
            ["Receptionist", "`reception@aarogya.local`",
             "Check-in, walk-ins and the queue manager"],
            ["Nurse", "`nurse@aarogya.local`", "The same front-desk tools"],
            ["Patient", "`arjun.patel@example.com`",
             "Booking, and a live token when one is issued"],
        ],
        [28 * mm, 54 * mm, CONTENT_W - 82 * mm],
    ))
    s.append(Spacer(1, 5))
    s.append(callout(
        "The seeder follows the clinic calendar",
        "Today's queue is built from the doctors who are actually rostered "
        "today. On a Sunday only emergency cover runs, so that is the "
        "department with a live queue, and the seeder prints which board to "
        "open rather than always naming the same one.",
    ))
    s.append(PageBreak())

    # ---------------- part 4 ----------------
    s.append(P("PART FOUR", EYEBROW))
    s.append(P("Using it, role by role", H1))
    s.append(P(
        "Each section below is a walkthrough of one person's working day. You "
        "only need the section that matches your role.",
        LEAD,
    ))

    # --- patient
    s.append(P("The patient", H2))
    s.append(P(
        "A patient can browse departments and doctors, and watch any "
        "waiting-room board, without an account. An account is needed only to "
        "book.",
    ))
    s.append(P("Booking an appointment", H3))
    s.append(steps([
        "Sign in, or choose <b>Register</b> and create a patient account. "
        "Registration can only ever create a patient; staff accounts are made "
        "by an administrator.",
        "Choose <b>Book appointment</b>. The wizard has four steps and will "
        "not let you past one until it has what it needs.",
        "<b>Department</b>, then <b>Doctor</b>. Each card shows the doctor's "
        "specialisation, experience, languages and fee.",
        "<b>Date and time.</b> Only genuinely free slots are offered - the "
        "server works them out from the doctor's clinic hours, their time off "
        "and what is already booked, so a slot cannot be taken twice.",
        "<b>Confirm.</b> Add the reason for the visit. You will get a booking "
        "code; the token comes later, at the desk.",
    ]))
    s.extend(shot("p-book.png",
                  "Step one of four. The panel on the right fills in as you go, "
                  "and says plainly that a walk-in is possible if nothing "
                  "suits."))

    s.append(P("On the day", H3))
    s.append(steps([
        "Arrive and check in at reception. This is what issues your token.",
        "Open <b>My queue</b>. It shows your token, your position, how many "
        "people are ahead of you and an estimated wait built from how long "
        "consultations are actually taking today.",
        "Watch for the card to change colour. When you are called it turns to "
        "the brand gradient and names your room.",
    ]))
    s.extend(shot("p-patient-queue.png",
                  "The patient's live view. The right-hand panel mirrors the "
                  "waiting-room board, so the phone and the wall never "
                  "disagree."))
    s.append(Spacer(1, 2))
    s.append(callout(
        "If you step out",
        "Stay nearby. If you are not there when your token is called, "
        "reception can put you back in the line - you keep your number, but "
        "you lose your place in the order.",
    ))

    # --- display
    s.append(P("The waiting-room display", H2))
    s.append(P(
        "A screen in the waiting area, opened once and left alone. It needs no "
        "sign-in and has no controls beyond a full-screen button.",
    ))
    s.append(steps([
        "On the waiting-room machine, open <b>/display</b> and pick the "
        "department. The address then contains the department code, for "
        "example <font face='Courier'>/display/EMER</font> - bookmark it.",
        "Press the expand button at the top right for full screen.",
        "Leave it. It updates itself over a live connection, and falls back to "
        "polling if that connection drops. The indicator at the top says which "
        "it is doing.",
    ]))
    s.extend(shot("p-board.png",
                  "The board. The token being served is the largest thing on "
                  "the screen and breathes slowly; those waiting are quiet by "
                  "comparison. Names are shortened because the screen is "
                  "public."))
    s.append(Spacer(1, 2))
    s.append(callout(
        "One screen, one department",
        "Open a second browser window for a second department. Each board is "
        "its own address, so two screens can show two waiting areas.",
    ))

    # --- desk
    s.append(P("The front desk", H2))
    s.append(P(
        "Receptionists and nurses share the same four tools. This is the busiest "
        "role in the system.",
    ))

    s.append(P("Checking someone in", H3))
    s.append(steps([
        "Open <b>Check-in desk</b>. It lists today's expected arrivals.",
        "Find the patient by name, phone or booking code.",
        "Press <b>Check in</b>. The token is issued at that moment and the "
        "patient appears on the board and in the doctor's list straight away.",
    ]))
    s.extend(shot("p-desk.png",
                  "The check-in desk: today's arrivals, searchable, with "
                  "check-in as the one obvious action per row."))

    s.append(P("A walk-in", H3))
    s.append(steps([
        "Open <b>Walk-in</b>. Search for the patient; if they are new, "
        "register them on the same screen.",
        "Choose the department and, if it matters, the doctor. The form only "
        "offers doctors who are on duty now and accept walk-ins.",
        "Set a priority if the case warrants it. Submit - this books and checks "
        "in together, and issues the token.",
    ]))
    s.extend(shot("p-walkin.png",
                  "Registering a walk-in. Booking and check-in happen in one "
                  "action, because the patient is already standing there."))

    s.append(P("Running the queue", H3))
    s.append(P(
        "The <b>Queue manager</b> is the live view of one department. Three "
        "tabs: everyone active, those still waiting, and those finished.",
    ))
    s.append(table(
        ["Action", "What it does", "When to use it"],
        [
            ["Call", "Announces the token and marks it called",
             "The room is free and it is their turn"],
            ["Recall", "Calls the same token again, and counts the recalls",
             "They did not come the first time"],
            ["Priority", "Moves them up the order - the number does not change",
             "Triage, an elderly patient, a clinical reason"],
            ["Skip", "Takes them out of the line but keeps the token alive",
             "Stepped out, or did not answer"],
            ["Back in queue", "Returns a skipped token to the line",
             "They came back"],
            ["Left", "Closes the token as having left without being seen",
             "They have gone home"],
        ],
        [26 * mm, CONTENT_W - 26 * mm - 50 * mm, 50 * mm],
    ))
    s.extend(shot("p-queues.png",
                  "The queue manager. Allergies are flagged on the row rather "
                  "than hidden in a profile, and each row carries only the "
                  "actions the desk is allowed to take."))
    s.append(Spacer(1, 2))
    s.append(callout(
        "What the desk cannot do",
        "Starting and finishing a consultation is the doctor's action, and the "
        "server will refuse it from a reception account with an explanation. "
        "This is not a UI restriction that could be worked around - it is "
        "checked on every request.",
        tone=colors.HexColor("#b45309"),
    ))

    # --- doctor
    s.append(P("The doctor", H2))
    s.append(P(
        "One screen for the working day, and one for the weekly timetable.",
    ))
    s.append(P("The consultation console", H3))
    s.append(P(
        "The console shows one primary action at a time, because at any moment "
        "there is only one right thing to do next.",
    ))
    s.append(steps([
        "<b>Call next patient</b> when the room is free. The board and the "
        "patient's phone both change immediately.",
        "<b>Start</b> when they sit down. This is what the timing is measured "
        "from.",
        "<b>Mark seen</b> when you are done. The consultation is recorded and "
        "your measured pace updates, which improves everybody else's estimate.",
        "<b>Skip</b> if they do not appear. They keep their token and reception "
        "can put them back.",
    ]))
    s.extend(shot("p-doctor.png",
                  "The console mid-consultation. The waiting list is below, in "
                  "calling order, and the measured pace - 9.5 minutes here - is "
                  "what the wait estimates are built from."))

    s.append(P("Clinic hours", H3))
    s.append(steps([
        "Open <b>My schedule</b>. It shows the whole week at once.",
        "Add, change or remove windows on any day, then save. The week is "
        "saved as a whole, so the screen you see is the week that will apply.",
        "Availability recalculates from the change; slots that no longer exist "
        "stop being offered.",
    ]))
    s.extend(shot("p-schedule.png",
                  "The weekly timetable. Editing is a draft until you save, "
                  "and the whole week is replaced in one transaction."))

    # --- admin
    s.append(P("The administrator", H2))
    s.append(P(
        "Structure, people and oversight. An administrator does not usually run "
        "a queue.",
    ))
    s.append(P("The overview", H3))
    s.append(P(
        "Live counts across every department, today's totals, and trends over "
        "the chosen period. Every chart has a <b>Table</b> toggle that shows "
        "the same numbers as rows, which is also what makes the figures "
        "readable to a screen reader and usable in a report.",
    ))
    s.extend(shot("p-admin.png",
                  "The hospital overview. Live counts above, today below, "
                  "trends at the foot - each chart switchable to a table."))

    s.append(P("Structure and people", H3))
    s.append(table(
        ["Screen", "What you do there"],
        [
            ["Departments", "Create departments, give each a code - which "
                            "becomes the token prefix - and a colour, and "
                            "manage its rooms."],
            ["Doctors", "Add a doctor, set their specialisation, fee, slot "
                        "length and room. Creating one makes the account; the "
                        "password is shown once."],
            ["Staff", "The same for receptionists and nurses."],
            ["Accounts", "Every account in one list. Deactivate rather than "
                         "delete, so the history stays intact."],
            ["Audit log", "Who did what, and when. Written by the services "
                          "themselves, so it cannot be bypassed by using the "
                          "API directly."],
        ],
        [30 * mm, CONTENT_W - 30 * mm],
    ))
    s.extend(shot("p-admin-depts.png",
                  "Departments and their rooms. The code set here becomes the "
                  "token prefix - CARD-001, EMER-001 - so choose it carefully."))
    s.append(Spacer(1, 2))
    s.append(callout(
        "Passwords are shown once",
        "When you create a doctor or a staff member the generated password "
        "appears a single time, with a copy button. It is not recoverable "
        "afterwards; it can only be reset.",
    ))
    s.append(PageBreak())

    # ---------------- part 5 ----------------
    s.append(P("PART FIVE", EYEBROW))
    s.append(P("Rules worth knowing", H1))
    s.append(P(
        "A handful of behaviours surprise people the first time. All of them "
        "are deliberate.",
        LEAD,
    ))

    s.append(P("Booking does not give you a token", H2))
    s.append(P(
        "An appointment is a promise about a time. A token is a place in "
        "today's line. The token is issued at check-in, when the patient is "
        "actually in the building, which is why the board never fills up with "
        "people who have not arrived.",
    ))

    s.append(P("Token numbers never change", H2))
    s.append(P(
        "Priority changes the order of service, not the number. If raising "
        "someone's priority renumbered the queue, every slip already handed out "
        "would be wrong.",
    ))

    s.append(P("Estimates are measurements, not promises", H2))
    s.append(P(
        "The wait shown is the median length of that doctor's recent "
        "consultations multiplied by the number of people ahead. It moves "
        "during the day as the clinic runs fast or slow. It needs at least "
        "three completed consultations before it will use measured data at "
        "all.",
    ))

    s.append(P("Skipping is reversible; leaving is not", H2))
    s.append(P(
        "A skipped token stays alive and can be put back in the line. Marking "
        "someone as having left closes the token. Reach for skip unless you "
        "know they have gone.",
    ))

    s.append(P("Nothing is really deleted", H2))
    s.append(P(
        "Departments, rooms and accounts are deactivated or soft-deleted. The "
        "history that refers to them has to keep making sense, and an audit "
        "log that points at a vanished department is not an audit log.",
    ))

    s.append(P("The system refuses impossible things", H2))
    s.append(P(
        "Double-booking a slot, completing a consultation that never started, "
        "checking in twice, issuing two of the same token - these come back as "
        "a clear refusal rather than being recorded and sorted out later. If "
        "you see one of those messages, the system is working.",
    ))

    s.append(P("When the live connection drops", H2))
    s.append(P(
        "Every live screen says so, and switches to refreshing on a timer. The "
        "numbers stay correct; they are just up to fifteen seconds behind. "
        "Nothing is lost and nothing needs restarting.",
    ))
    s.append(PageBreak())

    # ---------------- part 6 ----------------
    s.append(P("PART SIX", EYEBROW))
    s.append(P("Reference", H1))

    s.append(P("Where each screen lives", H2))
    s.append(table(
        ["Address", "Screen", "Who"],
        [
            ["`/`", "Landing page", "Anyone"],
            ["`/departments`", "Departments", "Anyone"],
            ["`/doctors`", "Find a doctor", "Anyone"],
            ["`/display`", "Pick a board", "Anyone"],
            ["`/display/:code`", "Waiting-room board", "Anyone, no sign-in"],
            ["`/login`, `/register`", "Sign in, create a patient account",
             "Signed out"],
            ["`/patient`", "Patient dashboard", "Patient"],
            ["`/patient/queue`", "My queue", "Patient"],
            ["`/book`", "Booking wizard", "Patient, front desk"],
            ["`/doctor`", "Consultation console", "Doctor"],
            ["`/doctor/schedule`", "Clinic hours", "Doctor"],
            ["`/desk`", "Check-in desk", "Front desk"],
            ["`/desk/walk-in`", "Walk-in registration", "Front desk"],
            ["`/desk/queues`", "Queue manager", "Front desk"],
            ["`/admin`", "Hospital overview", "Administrator"],
            ["`/admin/audit`", "Audit log", "Administrator"],
        ],
        [42 * mm, CONTENT_W - 42 * mm - 36 * mm, 36 * mm],
    ))

    s.append(P("The API", H2))
    s.append(P(
        "The API documents itself, from the same schema the front end's types "
        "are written against.",
    ))
    s.append(table(
        ["Address", "What it is"],
        [
            ["`/api/docs/`", "Swagger UI - browsable, and you can call it"],
            ["`/api/redoc/`", "ReDoc - better for reading"],
            ["`/api/schema/`", "The OpenAPI document itself"],
        ],
        [34 * mm, CONTENT_W - 34 * mm],
    ))
    s.append(Spacer(1, 4))
    s.append(P(
        "Endpoints are grouped under <font face='Courier'>/api/v1/</font> by "
        "app: <font face='Courier'>auth</font>, "
        "<font face='Courier'>catalog</font>, "
        "<font face='Courier'>accounts</font>, "
        "<font face='Courier'>scheduling</font>, "
        "<font face='Courier'>appointments</font>, "
        "<font face='Courier'>queues</font>, "
        "<font face='Courier'>notifications</font> and "
        "<font face='Courier'>dashboard</font> - 108 operations in all. "
        "Websockets live under <font face='Courier'>/ws/queue/</font>.",
    ))

    s.append(P("The checks the project has to pass", H2))
    s.append(P(
        "All of these are expected to be clean before a change is considered "
        "done.",
    ))
    s.append(code_block([
        "cd backend",
        "python -m pytest                 # 95 passed, 1 skipped (needs Postgres)",
        "python manage.py check",
        "python manage.py spectacular     # 108 operations, zero warnings",
        "ruff check .                     # config in backend/pyproject.toml",
        "",
        "cd ../frontend",
        "npx tsc -b                       # strict mode",
        "npm run lint",
        "npm run build",
    ]))
    s.append(Spacer(1, 5))
    s.append(callout(
        "Where to start reading the code",
        "<font face='Courier'>docs/PLAN.md</font> is the architecture, written "
        "before the code. After that, three files carry most of the thinking: "
        "<font face='Courier'>apps/scheduling/services.py</font> (what can be "
        "booked, and why not), "
        "<font face='Courier'>apps/queues/services.py</font> (tokens, calling "
        "order, measured pace) and "
        "<font face='Courier'>apps/core/transitions.py</font> (the state "
        "machines everything else obeys).",
    ))

    s.append(P("Project layout", H2))
    s.append(code_block([
        "backend/      Django project",
        "  apps/       accounts catalog scheduling appointments",
        "              queues notifications dashboard core",
        "  config/     settings (base / dev / prod / test), urls, asgi, celery",
        "  tests/      pytest suite",
        "frontend/     React single-page app",
        "  src/components/   ui primitives, domain pieces, charts, layout",
        "  src/features/     one folder per API area: hooks and types",
        "  src/pages/        one folder per audience",
        "  src/styles/       the token system, light and dark",
        "infra/        Dockerfiles, compose files, nginx",
        "docs/         PLAN.md (architecture), SETUP.md (running it)",
    ]))

    return s


if __name__ == "__main__":
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    build()
    print("wrote", OUT, os.path.getsize(OUT), "bytes")
