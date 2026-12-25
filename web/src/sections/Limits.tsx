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

// Names, roles and wording follow sections 9 and 10 of the repository README.
const TEAM = [
  ['Samra', 'Team Lead, GitHub Lead & Lead Systems Architect', 'MCS, NUST'],
  ['Yousaf', 'ML & AI Lead', 'SEECS, NUST'],
  ['Hijab', 'Frontend Developer & Literature Synthesis Lead', 'MCS, NUST'],
  ['Faiza', 'UI/UX & Domain Researcher', 'MCS, NUST'],
  ['Kashaf', 'Embedded Systems & Sensor Lead', 'MCS, NUST'],
]

export function Footer() {
  return (
    <footer>
      <h2 className="brand">The Blueprint 67</h2>
      <ul className="team">
        {TEAM.map(([name, role, school]) => (
          <li key={name}><strong>{name}</strong><span>{role}</span><span>{school}</span></li>
        ))}
      </ul>
      <div className="credits">
        <p>
          Carried out under faculty supervision at the Military College of Signals (MCS), National University of
          Sciences and Technology (NUST), Pakistan (Prof. Shibli Nisar).
        </p>
        <p>
          The first prototype was built during the NASA Space Apps Challenge 2026 in Islamabad. We gratefully
          acknowledge Wania, Data Engineer, who took part in the hackathon phase.
        </p>
        <p>
          We thank NASA Physical Sciences Informatics and the SAME, FLEX, BASS-II and Saffire research teams for the
          flight datasets. Earth imagery by NASA.
        </p>
      </div>
      <ul className="links">
        <li><a href={REPO}>Source code</a></li>
        <li><a href={`${REPO}/blob/main/docs/reports/Flame_in_Freefall_Technical_Report.pdf`}>Technical report</a></li>
        <li><a href={`${REPO}/blob/main/results/chained_loto_summary.md`}>Full results</a></li>
        <li><a href={`${REPO}/blob/main/LICENSE`}>AGPL-3.0 licence</a></li>
      </ul>
    </footer>
  )
}
