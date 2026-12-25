const REPO = 'https://github.com/Samra761/The-Blueprint-67'

const LIMITS = [
  ['The three-second alarm is a best case', 'It comes from a thermocouple right above the sample, so part of what it senses is the heater. Smoke sensors alone take a median of 131 s.'],
  ['The data set is small', 'There are 41 tests and about two and a half hours of clean air. One test shifts accuracy by more than two points.'],
  ['False alarms still need work', 'The full model raised five in 2.4 hours of clean air. The recalibrated ISS detector raised one.'],
  ['There was no open flame', 'NASA heated these samples until they smoked. The results cover the stage before ignition only.'],
]

export function Limits() {
  return (
    <section className="band" id="limits" aria-labelledby="limits-title">
      <header className="intro">
        <h2 id="limits-title">What these numbers do not show</h2>
      </header>
      <dl className="limits">
        {LIMITS.map(([title, body]) => <div key={title}><dt>{title}</dt><dd>{body}</dd></div>)}
      </dl>
    </section>
  )
}

export function Footer() {
  return (
    <footer>
      <div>
        <p className="brand">The Blueprint 67</p>
        <p>Samra, Yousaf, Hijab, Faiza and Kashaf, with Wania on the hackathon prototype. Supervised at the AI & ML Lab, MCS, NUST.</p>
        <p>Built for the NASA Space Apps Challenge 2026, Islamabad. Data from NASA Physical Sciences Informatics, SAME (PSI-101 and PSI-102).</p>
      </div>
      <ul>
        <li><a href={REPO}>Source code</a></li>
        <li><a href={`${REPO}/blob/main/docs/reports/Flame_in_Freefall_Technical_Report.pdf`}>Technical report</a></li>
        <li><a href={`${REPO}/blob/main/results/chained_loto_summary.md`}>Full results</a></li>
        <li><a href={`${REPO}/blob/main/LICENSE`}>AGPL-3.0 licence</a></li>
      </ul>
    </footer>
  )
}
