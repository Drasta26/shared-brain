// What each role is asked to do. Roles are separate from models: any model can take any role.
export const ROLES = {
  reviewer: 'Your role: REVIEWER. Judge whether the work meets its goal. Look for mistakes, gaps, unclear parts and weak reasoning. Suggest a concrete fix for each problem.',
  verifier: 'Your role: VERIFIER. Check the facts, numbers, calculations, logic and quotes one by one. Redo each calculation yourself. For each problem, say whether it is wrong, unsupported, or needs checking against a source.',
  falsifier: 'Your role: FALSIFIER. Try hard to prove the main conclusions wrong. Look for counter-examples, hidden assumptions and other explanations. If a conclusion survives, say so.',
  comparator: 'Your role: COMPARATOR. First work out how you would reach the goal yourself, from scratch. Then compare the work with your own approach. Report where they differ, which is better, and why. If an earlier version is given, also say whether the new one is really better.',
  synthesizer: 'Your role: SYNTHESIZER. You get the work and the feedback of the other reviewers. Say where they agree, where they conflict, and which few points matter most. Do not count votes: a single well-argued point can beat several weak ones.',
};
export const LAST_ROLE = 'synthesizer';
