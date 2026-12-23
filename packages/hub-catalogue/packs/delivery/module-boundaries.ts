import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-module-boundaries',
  name: 'Module boundaries',
  group: 'delivery',
  concern: 'module-boundaries',
  trigger: OWN_PARTS,
  why: 'several people change this code, so what may use what inside it has to be decided.',
  on: [
    { SIZE: ['team', 'teams'] },
  ],
  practice: 'Modules use each other only through their public API, and never in a cycle. What breaks this today may stay for now, but the limit is today\'s number, and it only goes down.',
  words: ['architecture', 'cycles', 'coupling', 'imports', 'layers', 'packages', 'monorepo', 'modular monolith'],
  because: 'Modules in a cycle cannot be changed, tested or released apart. An import around the API turns every inner detail into a promise.',
  costs: 'Sharing something means putting it in an API first. Your repository has to say what a module is: a package, a folder or a project.',
  questions: [
    { key: 'CYCLES', title: 'Cycles', label: 'How many dependency cycles are there today? 0 in a new project', default: '0', number: true },
    { key: 'IMPORTS', title: 'Ways around', label: 'How many imports reach past a module\'s public API today?', default: '0', number: true },
  ],
  rules: [
    {
      id: 'cycles',
      label: 'No new cycle',
      rule: 'There are at most {{CYCLES}} dependency cycles between modules. The limit is lowered as they are broken.',
      measured: 'Count the cycles in the import graph with a tool for your language, for example dependency-cruiser, ArchUnit or import-linter.',
      metrics: 'modules.cycles <= {{CYCLES}}',
      characteristic: 'maintainability',
    },
    {
      id: 'api-only',
      label: 'No way around the API',
      rule: 'At most {{IMPORTS}} imports reach into another module past its public API. The limit is lowered as they are moved.',
      measured: 'Count, in the same graph, the imports that reach into another module past its public API.',
      metrics: 'modules.internal-imports <= {{IMPORTS}}',
      characteristic: 'maintainability',
    },
  ],
  sources: [
    { title: 'Design Principles and Design Patterns, Robert C. Martin', url: 'https://objectmentor.com/resources/articles/Principles_and_Patterns.pdf' },
    { title: 'Building Evolutionary Architectures', url: 'https://evolutionaryarchitecture.com/' },
  ],
}

export default spec
