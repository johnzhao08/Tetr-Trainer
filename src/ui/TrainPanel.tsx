// The Train tab: the one thing to do next, and the other skills below it.
import type { ReactNode } from "react";
import type { Rank } from "../core/curriculum";
import type { Progress } from "../core/progress";
import { activeSkills, skillsFor, skillStatus, startFor } from "../core/skills";
import type { Skill, Start } from "../core/skills";
import { Icon } from "./Icon";
import { levelRows } from "./skillText";

type Props = { progress: Progress; onStart: (start: Start) => void };

export function TrainPanel({ rank, progress, onStart, children }: Props & {
  rank: Rank;
  /** Below what is next: ways to play without a goal, and what sets the goals. */
  children?: ReactNode;
}) {
  const skills = skillsFor(rank);
  const { active, keys, locked } = activeSkills(skills, progress);
  const shut = (s: Skill) => locked.includes(s) && !skillStatus(s, progress).done;
  // 40 lines and the full match are always open, and come after the others.
  const next = active[0] ?? skills.find((s) => !shut(s) && !skillStatus(s, progress).done);
  const others = skills.filter((s) => s !== next);
  const list = [...others.filter((s) => !shut(s)), ...others.filter(shut)];
  return (
    <>
      {next ? <NextUp skill={next} progress={progress} onStart={onStart} />
        : <p className="skills-done">Every skill is done. Pick a higher rank for new goals.</p>}
      {children}
      <section className="level-section" aria-labelledby="skills-title">
        <h2 id="skills-title">{next ? "Other skills" : "Skills"}</h2>
        <ul className="skill-list">
          {list.map((skill) => <SkillRow key={skill.id} skill={skill} shut={shut(skill)} progress={progress} onStart={onStart} />)}
        </ul>
        {list.some(shut) && <p className="step-note">Pass level 1 of {keys.map((s) => s.title).join(" or ")} to open one more.</p>}
      </section>
    </>
  );
}

const levelText = ({ levels }: Skill, current: number) => `Level ${current + 1} of ${levels.length}: ${levels[current].title}`;

function NextUp({ skill, progress, onStart }: Props & { skill: Skill }) {
  const { levels, current } = skillStatus(skill, progress);
  const level = skill.levels[current];
  return (
    <section className="next-up" aria-labelledby="next-title">
      <h2 id="next-title">Next up: {skill.title}</h2>
      <p className="step-note">{levelText(skill, current)}</p>
      <p>{level.goal}.</p>
      <ul className="skill-rows">
        {levelRows(level, levels[current], progress).map(({ text, share }) => (
          <li key={text}>
            {text}
            {share > 0 && (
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
            )}
          </li>
        ))}
      </ul>
      <button className="button primary large" aria-label={`Start ${skill.title}`} onClick={() => onStart(startFor(level, progress))}>
        Start
        <Icon name="arrow" />
      </button>
    </section>
  );
}

/** What a skill asks for is on the screen its row opens. */
function SkillRow({ skill, shut, progress, onStart }: Props & { skill: Skill; shut: boolean }) {
  const { current, done } = skillStatus(skill, progress);
  const text = (
    <>
      <strong>{skill.title}</strong>
      <span>{shut ? "Locked" : done ? "All levels passed" : levelText(skill, current)}</span>
    </>
  );
  return (
    <li>
      {shut ? <div className="skill-row">{text}</div> : (
        <button className="skill-row" onClick={() => onStart(startFor(skill.levels[current], progress))}>
          {text}
          <Icon name="arrow" />
        </button>
      )}
    </li>
  );
}
