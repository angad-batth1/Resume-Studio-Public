import { blankJake, E, F, S, uid, type Entry, type Section } from "./model.ts";

function entry(kind: Entry["kind"], fields: string[], bullets: string[]) {
  const row = E(kind);
  fields.forEach((text, i) => (row.fields[i].text = text));
  row.bullets = bullets.map((text) => F(text));
  return row;
}
const role = (
  title: string,
  dates: string,
  organization: string,
  place: string,
  ...points: string[]
) => entry("heading", [title, dates, organization, place], points);
const project = (
  name: string,
  tools: string,
  date: string,
  ...points: string[]
) => entry("project", [name, tools, date], points);
const skill = (label: string, value: string) =>
  entry("skill", [label, value], []);
function section(title: string, ...entries: Entry[]) {
  return { ...S(title, entries[0].kind), entries };
}
function sample(
  name: string,
  city: string,
  phone: string,
  ...sections: Section[]
) {
  const doc = blankJake(name);
  doc.name.text = name;
  Object.assign(doc.layout, { line: 1.15, section: 0, entry: -3, bullet: 0 });
  const handle = name.toLowerCase().replace(" ", ".");
  const email = handle + "@example.com";
  const site = "example.org/" + handle;
  doc.contacts = [
    [city, ""],
    [phone, ""],
    [email, "mailto:" + email],
    [site, "https://" + site],
  ].map(([text, url]) => ({
    id: uid(),
    label: F(text),
    url,
    underline: !!url,
  }));
  doc.sections = sections;
  return doc;
}

export const templates = [
  {
    id: "blank",
    title: "Blank",
    school: "Jake’s Resume",
    make: () => blankJake("Untitled résumé"),
  },
  {
    id: "mit",
    title: "Software Engineer",
    school: "MIT",
    make: () =>
      sample(
        "Iris Vale",
        "Cambridge, MA",
        "617-555-0104",
        section(
          "Education",
          role(
            "Massachusetts Institute of Technology",
            "Sep 2023 – May 2027",
            "BS in Computer Science and Engineering, GPA 4.9/5.0",
            "Cambridge, MA",
            "Completed graduate coursework in distributed systems, database systems and computer networks.",
          ),
        ),
        section(
          "Experience",
          role(
            "Software Engineering Intern, Storage",
            "Jun – Aug 2026",
            "Ternwick Systems",
            "Seattle, WA",
            "Traced intermittent read stalls to lock contention during compaction using Go mutex profiles and request traces.",
            "Split the block cache into 32 shards, cutting p99 read latency from 48 to 19 ms at 12,000 requests per second.",
            "Added a replay test for hot keys that caught two regressions before the next storage release.",
          ),
          role(
            "Undergraduate Researcher",
            "Sep 2025 – May 2026",
            "Elmquay Computing Lab",
            "Cambridge, MA",
            "Built a Rust harness to replay 1.8 million scheduling decisions from a shared GPU cluster.",
            "Compared backfilling policies across 20 workload mixes, reducing median queue time by 17% in simulation.",
            "Isolated starvation of long jobs and introduced an age limit that bounded delays in every test trace.",
          ),
          role(
            "Software Engineering Intern, Developer Tools",
            "Jun – Aug 2025",
            "Brindlepath Cloud",
            "Boston, MA",
            "Replaced full repository builds with dependency-aware test selection for 64 Python services.",
            "Reduced median pull request checks from 14 to 8 minutes while running the full suite nightly.",
            "Instrumented cache misses in CI and identified six packages invalidating builds on unrelated edits.",
          ),
        ),
        section(
          "Selected Projects",
          project(
            "Quorum Log",
            "Go, gRPC, Raft",
            "Fall 2026",
            "Implemented leader election, log replication and snapshot recovery for a five-node key-value store.",
            "Verified linearizable reads across 2,000 seeded runs with network partitions, dropped replies and node restarts.",
          ),
          project(
            "Column Scan",
            "C++, AVX2, Linux perf",
            "Spring 2026",
            "Designed a vectorized scan operator with dictionary encoding and predicate pushdown for integer columns.",
            "Measured 2.6× higher throughput than a scalar scan on 40 million rows using a single CPU core.",
          ),
        ),
        section(
          "Technical Skills",
          skill("Languages", "Go, Rust, C++, Python, SQL"),
          skill(
            "Infrastructure",
            "Linux, Kubernetes, PostgreSQL, Redis, Prometheus, OpenTelemetry",
          ),
          skill(
            "Testing & Profiling",
            "pprof, perf, Criterion, pytest, GitHub Actions",
          ),
        ),
      ),
  },
  {
    id: "waterloo",
    title: "Computer Science Co-op",
    school: "University of Waterloo",
    make: () =>
      sample(
        "Mira Fenwick",
        "Waterloo, ON",
        "519-555-0116",
        section(
          "Education",
          role(
            "University of Waterloo",
            "Sep 2024 – Apr 2029",
            "Honours Bachelor of Computer Science, Co-op, 3A, Fall 2026",
            "Waterloo, ON",
            "Maintained an 89% average through 2B, including Data Structures and Algorithms and Logic for Computing.",
          ),
        ),
        section(
          "Technical Skills",
          skill("Languages", "TypeScript, Python, C++, SQL, Bash"),
          skill(
            "Tools",
            "React, Node.js, FastAPI, PostgreSQL, Docker, Git, Playwright",
          ),
        ),
        section(
          "Co-op Experience",
          role(
            "Backend Developer",
            "May – Aug 2026",
            "Mapleweir Freight",
            "Mississauga, ON",
            "Built a FastAPI endpoint to reconcile shipment scans from four carriers against warehouse manifests.",
            "Grouped duplicate scans by shipment and event time, cutting false exception alerts from 56 to 14 per week.",
            "Added a partial index on unresolved shipments that reduced dashboard load time from 2.3 s to 410 ms.",
          ),
          role(
            "Software Developer",
            "Sep – Dec 2025",
            "Birchloom Learning",
            "Kitchener, ON",
            "Shipped a React timetable editor used by 38 tutors to move sessions without retyping student details.",
            "Prevented double bookings with a PostgreSQL exclusion constraint and tested concurrent edits in Playwright.",
            "Reproduced a daylight saving bug and added 24 regression cases across six Canadian time zones.",
          ),
        ),
        section(
          "Projects",
          project(
            "Office Hours Queue",
            "TypeScript, Node.js, Server-Sent Events",
            "Fall 2026",
            "Built a live help queue with private ticket links and automatic reconnection for a peer tutoring group.",
            "Tested 250 simultaneous clients and kept ticket updates under 180 ms at the 95th percentile.",
          ),
          project(
            "Tiny Index",
            "C++, Python, CMake",
            "Winter 2026",
            "Implemented a positional inverted index for phrase queries over 60,000 public-domain text passages.",
            "Compressed postings with variable-byte encoding, reducing the index from 82 MB to 34 MB.",
          ),
        ),
        section(
          "Design Team",
          role(
            "Telemetry Developer",
            "Jan 2026 – Present",
            "Pinion Ridge Electric Racing",
            "Waterloo, ON",
            "Decoded CAN bus frames into a Python dashboard for battery temperature and cell voltage.",
            "Worked with three electrical leads to flag missing samples before track tests, saving 20 minutes per run.",
          ),
        ),
      ),
  },
  {
    id: "rotman",
    title: "Finance and Consulting",
    school: "University of Toronto",
    make: () =>
      sample(
        "Nadia Lark",
        "Toronto, ON",
        "416-555-0127",
        section(
          "Education",
          role(
            "University of Toronto, Rotman Commerce",
            "Sep 2023 – Jun 2027",
            "Bachelor of Commerce, Finance and Economics Specialist, GPA 3.86/4.00",
            "Toronto, ON",
            "Earned Dean’s List standing in three years and completed courses in econometrics and corporate finance.",
          ),
        ),
        section(
          "Professional Experience",
          role(
            "Investment Banking Summer Analyst",
            "May – Aug 2026",
            "Glenmere Quay Advisory",
            "Toronto, ON",
            "Built a three-statement model for a $42M revenue packaging business using five years of monthly results.",
            "Normalized EBITDA for one-time freight costs and owner compensation with support from 26 ledger entries.",
            "Valued the business using a DCF and eight trading comparables, testing margins and exit multiples.",
            "Prepared a working capital bridge that explained $1.2M of seasonal funding needs for the buyer briefing.",
          ),
          role(
            "Strategy Intern",
            "May – Aug 2025",
            "Alderhollow Partners",
            "Toronto, ON",
            "Mapped 165 customer accounts by region and order size to evaluate a second distribution centre.",
            "Interviewed nine branch managers and reconciled delivery logs with invoices to estimate cost per stop.",
            "Identified $180K in potential annual savings from route changes and outlined a pilot for two branches.",
          ),
          role(
            "Financial Planning Intern",
            "May – Aug 2024",
            "Copperfern Foods",
            "Hamilton, ON",
            "Reconciled weekly sales and rebate files for 12 grocery accounts in Excel using Power Query.",
            "Separated price and volume effects in a monthly variance report, cutting preparation from four hours to one.",
          ),
        ),
        section(
          "Investment Research and Leadership",
          role(
            "Industrials Sector Lead",
            "Sep 2025 – Present",
            "Northbell Student Investment Fund",
            "Toronto, ON",
            "Led four analysts in covering six industrial firms for a student-run simulated portfolio.",
            "Challenged a rail equipment buy thesis by modelling a two-quarter order delay that erased 11% upside.",
          ),
          project(
            "Retail Expansion Case",
            "Team Captain, Harbourglass Case Challenge",
            "Mar 2026",
            "Placed second among 24 teams with a staged rollout plan tied to store contribution and lease breakpoints.",
            "Built a break-even model showing that three smaller sites required 18% less capital than a flagship store.",
          ),
        ),
        section(
          "Skills",
          skill(
            "Financial Analysis",
            "Discounted cash flow, comparable companies, scenario analysis, unit economics",
          ),
          skill(
            "Tools",
            "Excel (Power Query, PivotTables, sensitivity tables), PowerPoint, SQL, Python (pandas)",
          ),
        ),
      ),
  },
  {
    id: "cmu",
    title: "AI and Research",
    school: "Carnegie Mellon University",
    make: () =>
      sample(
        "Evan Hollis",
        "Pittsburgh, PA",
        "412-555-0138",
        section(
          "Education",
          role(
            "Carnegie Mellon University",
            "Aug 2025 – May 2027",
            "MS in Machine Learning, Probabilistic Graphical Models, Convex Optimization",
            "Pittsburgh, PA",
          ),
          role(
            "University of Michigan",
            "Sep 2021 – May 2025",
            "BS in Mathematics and Computer Science, GPA 3.91/4.00",
            "Ann Arbor, MI",
          ),
        ),
        section(
          "Research and Engineering Experience",
          role(
            "Graduate Research Assistant",
            "Sep 2025 – Present",
            "Ashmere Statistical Learning Lab",
            "Pittsburgh, PA",
            "Designed a benchmark for confidence calibration under label shift using 12 image classification datasets.",
            "Separated calibration and test sets by acquisition site to prevent leakage between related samples.",
            "Reduced mean calibration error from 8.1% to 4.7% with temperature scaling on held-out validation data.",
            "Estimated uncertainty with 1,000 site-level bootstrap samples and reported results across five random seeds.",
          ),
          role(
            "Machine Learning Engineering Intern",
            "May – Aug 2026",
            "Rookfen Vision",
            "Boston, MA",
            "Profiled a defect detector on an edge GPU and traced 37% of inference time to image resizing.",
            "Fused preprocessing operations and enabled mixed precision, cutting median latency from 46 to 28 ms.",
            "Audited recall by defect size on 9,600 labelled frames and caught a 3-point drop for hairline cracks.",
          ),
          role(
            "Undergraduate Research Assistant",
            "Jan 2024 – Apr 2025",
            "Lindenwake Methods Group",
            "Ann Arbor, MI",
            "Implemented sparse Gaussian process baselines for hourly demand forecasts at 84 sensor sites.",
            "Compared inducing point selection methods using rolling windows and tracked error by forecast horizon.",
          ),
        ),
        section(
          "Illustrative Research Projects",
          project(
            "Selective Prediction for Noisy Labels",
            "PyTorch, Hydra",
            "Fall 2026",
            "Evaluated abstention rules under synthetic label noise and plotted risk against retained sample coverage.",
            "Matched ensemble accuracy at 80% coverage using one model and a learned confidence head.",
          ),
          project(
            "Low-Rank Adaptation Study",
            "JAX, Optax",
            "Spring 2026",
            "Varied adapter rank at a fixed token budget and measured peak memory and validation loss over 36 runs.",
            "Cut optimizer memory by 43% at rank eight while keeping validation loss within 0.02 of full fine-tuning.",
          ),
        ),
        section(
          "Research Tools",
          skill("Languages", "Python, C++, SQL, R"),
          skill(
            "Frameworks & Methods",
            "PyTorch, JAX, scikit-learn, NumPy, Slurm, ablation studies, bootstrap intervals",
          ),
        ),
      ),
  },
  {
    id: "ubc",
    title: "Product and Engineering",
    school: "University of British Columbia",
    make: () =>
      sample(
        "Leah Marlow",
        "Vancouver, BC",
        "604-555-0149",
        section(
          "Education",
          role(
            "University of British Columbia",
            "Sep 2021 – May 2026",
            "Bachelor of Applied Science in Mechanical Engineering, Co-op",
            "Vancouver, BC",
            "Applied coursework in mechatronics, manufacturing and ergonomics to a senior design project.",
          ),
        ),
        section(
          "Engineering Experience",
          role(
            "Product Development Intern",
            "May – Dec 2025",
            "Reefwillow Mobility",
            "Richmond, BC",
            "Observed 14 bike mechanics installing a cargo rack and traced most fitting errors to reversed spacers.",
            "Prototyped a keyed spacer in three sizes and reduced median installation time from 18 to 11 minutes.",
            "Ran 10,000 vibration cycles on a bench fixture and documented fastener torque loss for the design review.",
            "Worked with purchasing to consolidate two brackets into one stamping, saving $3.40 per assembly.",
          ),
          role(
            "Mechanical Engineering Intern",
            "May – Aug 2024",
            "Tidebirch Instruments",
            "Burnaby, BC",
            "Redesigned a sensor enclosure in SolidWorks to route cables clear of a compressed perimeter seal.",
            "Built a pressure decay fixture that let technicians screen 16 housings per hour instead of six.",
            "Released tolerance drawings and an illustrated assembly guide after two pilot builds with production staff.",
          ),
        ),
        section(
          "Selected Design Projects",
          project(
            "One-Handed Jar Opener",
            "Capstone Lead, Mechanical and Electrical Design",
            "Jan – Apr 2026",
            "Led five students through interviews, concept selection and four prototype builds for a tabletop opener.",
            "Translated grip trials into a 12 N maximum lever force and tested the mechanism on six lid diameters.",
            "Integrated a current cutoff with the controls lead to stop the motor within 150 ms of a stall.",
          ),
          project(
            "Cold Chain Logger",
            "Arduino, Fusion 360, Python",
            "Spring 2025",
            "Paired with a food science student to record temperature excursions in reusable delivery totes.",
            "Calibrated eight sensors against a reference probe to within 0.4 degrees Celsius over a 2–10 degree range.",
          ),
        ),
        section(
          "Leadership",
          project(
            "Workshop Coordinator",
            "Westcove Student Makers",
            "Sep 2023 – Apr 2025",
            "Trained 32 students in laser cutting and introduced a material checklist that halved failed first cuts.",
          ),
        ),
        section(
          "Engineering Tools",
          skill(
            "Product Design",
            "SolidWorks, Fusion 360, GD&T, Figma, rapid prototyping, tolerance analysis",
          ),
          skill(
            "Analysis & Testing",
            "ANSYS Mechanical, MATLAB, Python, Excel, data acquisition, fixture design",
          ),
        ),
      ),
  },
];
