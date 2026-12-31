import { explainTerm, GLOSSARY_ORDER, termLabel } from "../core/glossary";
import { More } from "./More";

export const Glossary = () => (
  <More title="What the numbers mean">
    <dl className="glossary">
      {GLOSSARY_ORDER.map((id) => (
        <div key={id}>
          <dt>{termLabel(id)}</dt>
          <dd>{explainTerm(id)}</dd>
        </div>
      ))}
    </dl>
  </More>
);
