import { br, ln, type TreeSrc } from './schema'

const tree: TreeSrc = {
  id: 'academic',
  name: 'Academic core',
  about: 'The maths, science and study habits every course leans on.',
  refreshDays: 90,
  branches: [
    br('Calculus', 'Limits and continuity | Derivatives and rates | Integrals and series'),
    br('Linear algebra', 'Vectors and matrices | Systems and rank | Eigenvalues and decompositions'),
    br('Probability', 'Counting and events | Random variables | Limit theorems'),
    br('Statistics', 'Describing data | Estimation and intervals | Tests and regression'),
    br('Discrete maths', 'Sets and logic | Graphs and relations | Proof by induction'),
    br('Mechanics', 'Forces and motion | Energy and momentum | Rotation and oscillation'),
    br('Electromagnetism', 'Fields and potential | Circuits and induction | Maxwell and waves'),
    br('Chemistry basics', 'Atoms and bonding | Reactions and balance | Equilibrium and energy'),
    br('Data structures', 'Arrays and lists | Trees and hashing | Graphs and heaps'),
    br('Algorithms', 'Complexity | Sorting and searching | Dynamic programming and greedy'),
    br('Writing', 'Clear sentences | Structure of an argument | A full report'),
    br('Reading papers', 'Abstract and figures first | Following the method | Summarising in your own words'),
    br('Exam technique', 'Reading the question | Timing a paper | Reviewing mistakes'),
    br('Academic capstone', 'Choose a question | Collect and check sources | A short research note', true),
  ],
  links: [
    ln('academic/probability/random-variables', 'academic/calculus/integrals-and-series', 'A continuous random variable is handled with integrals.'),
    ln('academic/statistics/estimation-and-intervals', 'academic/probability/limit-theorems', 'A confidence interval rests on the central limit theorem.'),
    ln('academic/electromagnetism/maxwell-and-waves', 'academic/calculus/integrals-and-series', "Maxwell's equations are written with integrals and derivatives."),
    ln('academic/mechanics/energy-and-momentum', 'academic/calculus/derivatives-and-rates', 'Force is the rate of change of momentum.'),
    ln('academic/algorithms/dynamic-programming-and-greedy', 'academic/discrete-maths/proof-by-induction', 'Proving a dynamic programme or a greedy choice correct is an induction.'),
    ln('academic/data-structures/graphs-and-heaps', 'academic/discrete-maths/graphs-and-relations', 'A graph structure stores the graphs of discrete maths.'),
    ln('academic/reading-papers/following-the-method', 'academic/statistics/tests-and-regression', 'Most methods sections report tests and regressions.'),
    ln('academic/academic-capstone/a-short-research-note', 'academic/writing/a-full-report', 'A research note is a full report in short form.'),
  ],
}
export default tree
