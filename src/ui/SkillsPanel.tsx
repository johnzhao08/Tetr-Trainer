// The Skills tab: what to train now, and what comes later.
import type { Rank } from "../core/curriculum";
import type { Progress } from "../core/progress";
import { activeSkills, skillsFor, skillStatus, startFor } from "../core/skills";
import type { Skill, Start } from "../core/skills";
import { levelRows } from "./skillText";

type Props = { progress: Progress; onStart: (start: Start) => void };

export function SkillsPanel({ rank, progress, onStart }: Props & { rank: Rank }) {
  const skills = skillsFor(rank);
  const { active, open, locked } = activeSkills(skills, progress);
  const done = (s: Skill) => skillStatus(s, progress).done;
  const card = { progress, onStart };
  const later = [...open, ...locked].filter((s) => !active.includes(s));
  return (
    <section aria-labelledby="skills-title">
      <h2 id="skills-title" className="visually-hidden">Your skills</h2>
      {active.length > 0 ? (
        <div className="skill-grid">
          {active.map((skill) => <SkillCard key={skill.id} skill={skill} big {...card} />)}
        </div>
      ) : (
        <p className="skills-done">Every skill is done. Pick a higher rank for new goals.</p>
      )}
      <div className="skill-grid small">
        {skills.filter((s) => s.id === "sprint" || s.id === "match").map((skill) => (
          <SkillCard key={skill.id} skill={skill} {...card} />
        ))}
      </div>
      {later.length > 0 && (
        <ul className="later-list" aria-label="Other skills">
          {later.map((skill) => {
            // Each pass opens one skill, so the nth locked one needs n more.
            const more = locked.indexOf(skill) + 1;
            const finished = done(skill);
            const shut = more > 0 && !finished;
            const note = finished ? "All levels passed" : !shut ? "Open"
              : `Opens after you pass level 1 of ${more === 1 ? "one more skill" : `${more} more skills`}`;
            return (
              <li key={skill.id}>
                <strong>{skill.title}</strong>
                <span>{note}</span>
                {!shut && (
                  <button
                    className="text-button"
                    aria-label={`${finished ? "Play again" : "Start"}: ${skill.title}`}
                    onClick={() => onStart(startFor(skill.levels[skillStatus(skill, progress).current], progress))}
                  >
                    {finished ? "Play again" : "Start"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function SkillCard({ skill, big, progress, onStart }: Props & { skill: Skill; big?: true }) {
  const { levels, current, done } = skillStatus(skill, progress);
  const level = skill.levels[current];
  return (
    <article className="skill-card" aria-labelledby={`skill-${skill.id}`}>
      <h3 id={`skill-${skill.id}`}>{skill.title}</h3>
      {big && <p className="skill-blurb">{skill.blurb}</p>}
      <p className="skill-level">
        {done ? "All levels passed" : `Level ${current + 1} of ${skill.levels.length}: ${level.title}`}
      </p>
      <p>{level.goal}</p>
      <ul className="skill-rows">
        {levelRows(level, levels[current], progress).map(({ text, share }) => (
          <li key={text}>
            {text}
            <div
              className="gate-bar"
              role="progressbar"
              aria-label={`${skill.title}: ${text}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(share * 100)}
              aria-valuetext={text}
            >
              <span style={{ width: `${share * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <button
        className={big ? "button primary large" : "button"}
        aria-label={`Start ${skill.title}`}
        onClick={() => onStart(startFor(level, progress))}
      >
        Start
      </button>
    </article>
  );
}
