import { br, ln, type TreeSrc } from './schema'

const tree: TreeSrc = {
  id: 'engineering',
  name: 'Engineering and making',
  about: 'Building things that run: code, circuits and the habits that keep them working.',
  refreshDays: 90,
  branches: [
    br('Programming fundamentals', 'Variables and control flow | Functions and data | A program of 200 lines'),
    br('Web', 'Pages and styling | Scripts and requests | A small working site'),
    br('Systems and OS', 'Processes and files | Memory and scheduling | Reading a system log'),
    br('Networks', 'Addresses and packets | Protocols and ports | Tracing a request'),
    br('Databases', 'Tables and keys | Queries and joins | Schema design'),
    br('Electronics', 'Ohm and Kirchhoff | Transistors and op-amps | A powered, tested circuit'),
    br('Embedded', 'Pins and timers | Serial and interrupts | A board that runs on its own'),
    br('Signal processing', 'Sampling | Filters and the FFT | A measured spectrum'),
    br('Machine learning basics', 'Data and splits | Fitting a model | Checking what it learned'),
    br('Version control', 'Commits and history | Branches and merges | A reviewed change'),
    br('Testing', 'A first unit test | Fixtures and edge cases | A suite that guards a change'),
    br('Hardware debugging', 'A multimeter | A logic probe or scope | Isolating a fault'),
  ],
  links: [
    ln('engineering/machine-learning-basics/fitting-a-model', 'academic/linear-algebra/systems-and-rank', 'Fitting a linear model solves a system of equations (least squares).'),
    ln('engineering/machine-learning-basics/checking-what-it-learned', 'academic/statistics/tests-and-regression', 'Checking a model is a statistical test on held-out data.'),
    ln('engineering/signal-processing/filters-and-the-fft', 'academic/calculus/integrals-and-series', 'The Fourier transform is built from series and integrals.'),
    ln('engineering/electronics/ohm-and-kirchhoff', 'academic/electromagnetism/circuits-and-induction', 'Ohm and Kirchhoff are the circuit laws of electromagnetism.'),
    ln('engineering/embedded/pins-and-timers', 'engineering/electronics/ohm-and-kirchhoff', 'Driving a pin safely needs the current through its resistor.'),
    ln('engineering/hardware-debugging/a-multimeter', 'engineering/electronics/ohm-and-kirchhoff', 'A reading means something only against the expected voltage and current.'),
    ln('engineering/databases/queries-and-joins', 'academic/discrete-maths/sets-and-logic', 'A join and a filter are set operations and logic.'),
    ln('engineering/testing/a-suite-that-guards-a-change', 'engineering/version-control/branches-and-merges', 'A suite guards a change on its branch before the merge.'),
    ln('engineering/networks/tracing-a-request', 'engineering/systems-and-os/processes-and-files', 'A request is traced through the processes and files that serve it.'),
  ],
}
export default tree
