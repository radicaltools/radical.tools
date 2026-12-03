// The VS Code extension checks model files opened as text (*.c4.json,
// *.radical) against a JSON schema it ships: package.json names the schema
// under contributes.jsonValidation, and VS Code's JSON support marks what
// breaks it and completes what it offers. Read here from the extension's own
// files: the manifest, what the package leaves out, the schema, and the
// example model the extension ships.
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const EXTENSION = resolve(import.meta.dirname, '../apps/vscode')
const manifest = JSON.parse(readFileSync(join(EXTENSION, 'package.json'), 'utf8'))

/** The schema the manifest gives files named `fileMatch`. */
function schemaFor(fileMatch) {
  const entry = (manifest.contributes?.jsonValidation ?? []).find((v) => v.fileMatch === fileMatch)
  if (!entry) throw new Error(`package.json has no jsonValidation for ${fileMatch}.`)
  return resolve(EXTENSION, entry.url)
}

/** The keywords of JSON Schema draft-07 the check below knows. */
const KNOWN = new Set(['$schema', '$id', '$ref', 'title', 'description', 'definitions', 'type', 'enum', 'oneOf', 'minimum', 'pattern', 'items', 'properties', 'required', 'additionalProperties'])

/** Every schema inside `schema`, itself among them. */
function schemas(schema) {
  const inner = [
    ...Object.values(schema.definitions ?? {}),
    ...Object.values(schema.properties ?? {}),
    ...(schema.oneOf ?? []),
    ...(schema.items ? [schema.items] : []),
    ...(schema.additionalProperties && typeof schema.additionalProperties === 'object' ? [schema.additionalProperties] : []),
  ]
  return [schema, ...inner.flatMap(schemas)]
}

const typeOf = (value) => (value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value)

/** What breaks `schema` in `value`, each with the place VS Code would mark:
 *  draft-07, for the keywords in KNOWN. */
function problems(schema, value, root = schema, path = '') {
  if (schema.$ref) {
    const target = schema.$ref.replace(/^#\//, '').split('/').reduce((at, key) => at?.[key], root)
    if (!target) throw new Error(`The schema refers to ${schema.$ref}, which it does not have.`)
    return problems(target, value, root, path)
  }
  const at = path || '/'
  const type = typeOf(value)
  if (schema.type) {
    const types = [].concat(schema.type)
    if (!types.includes(type) && !(type === 'integer' && types.includes('number'))) return [`${at}: is not ${types.join(' or ')}`]
  }
  const found = []
  if (schema.enum && !schema.enum.includes(value)) found.push(`${at}: is none of ${schema.enum.join(', ')}`)
  if (schema.oneOf && schema.oneOf.filter((one) => problems(one, value, root, path).length === 0).length !== 1) found.push(`${at}: fits not exactly one of its forms`)
  if (schema.minimum !== undefined && typeof value === 'number' && value < schema.minimum) found.push(`${at}: is below ${schema.minimum}`)
  if (schema.pattern && typeof value === 'string' && !new RegExp(schema.pattern).test(value)) found.push(`${at}: does not match ${schema.pattern}`)
  if (type === 'array' && schema.items) value.forEach((item, i) => found.push(...problems(schema.items, item, root, `${path}/${i}`)))
  if (type === 'object') {
    for (const key of schema.required ?? []) if (!(key in value)) found.push(`${at}: has no ${key}`)
    for (const [key, item] of Object.entries(value)) {
      const known = schema.properties?.[key]
      if (known) found.push(...problems(known, item, root, `${path}/${key}`))
      else if (schema.additionalProperties === false) found.push(`${at}: has ${key}, which the format does not know`)
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') found.push(...problems(schema.additionalProperties, item, root, `${path}/${key}`))
    }
  }
  return found
}

describe('the VS Code extension\'s schema of the model format', () => {
  const file = schemaFor('*.radical')
  const schema = JSON.parse(readFileSync(file, 'utf8'))
  const example = () => JSON.parse(readFileSync(join(EXTENSION, 'example/demo.radical'), 'utf8'))

  it('is given to .c4.json and .radical files, and is in the package', () => {
    expect(schemaFor('*.c4.json')).toBe(file)
    expect(relative(EXTENSION, file)).toBe(join('schemas', 'c4.schema.json'))
    expect(existsSync(file)).toBe(true)
    // What .vscodeignore names stays out of the package: the schema is not among it.
    const ignored = readFileSync(join(EXTENSION, '.vscodeignore'), 'utf8').split('\n').map((line) => line.trim()).filter(Boolean)
    expect(ignored.length).toBeGreaterThan(0)
    expect(ignored.filter((pattern) => /^(\*\*\/)?(schemas\b|\*\.json$|\*$)/.test(pattern))).toEqual([])
    // The extension is what gives .radical files their name in VS Code.
    expect(manifest.contributes.languages.some((language) => language.extensions.includes('.radical'))).toBe(true)
  })

  it('is a draft-07 schema of a model: an object with nodes and relations', () => {
    expect(schema.$schema).toBe('http://json-schema.org/draft-07/schema#')
    expect(schema.type).toBe('object')
    expect(schema.required).toEqual(['nodes', 'relations'])
    // Only keywords the check in this file reads, so nothing it says is left unchecked.
    for (const part of schemas(schema)) expect(Object.keys(part).filter((keyword) => !KNOWN.has(keyword))).toEqual([])
  })

  it('passes the example model the extension ships', () => {
    expect(problems(schema, example())).toEqual([])
  })

  it('marks what is wrong in a model, where it is wrong', () => {
    const noLabel = example()
    delete noLabel.nodes[0].label
    expect(problems(schema, noLabel)).toEqual(['/nodes/0: has no label'])

    const wrongType = example()
    wrongType.nodes[1].type = 'microservice'
    expect(problems(schema, wrongType)).toEqual([expect.stringMatching(/^\/nodes\/1\/type: is none of person, system, container/)])

    const textAsNumber = example()
    textAsNumber.nodes[0].x = '120'
    expect(problems(schema, textAsNumber)).toEqual(['/nodes/0/x: is not number'])

    expect(problems(schema, { nodes: [] })).toEqual(['/: has no relations'])
    expect(problems(schema, { ...example(), elements: [] })).toEqual(['/: has elements, which the format does not know'])

    const danglingKey = example()
    danglingKey.relations[0].from = danglingKey.relations[0].sourceId
    delete danglingKey.relations[0].sourceId
    expect(problems(schema, danglingKey)).toEqual(['/relations/0: has no sourceId', '/relations/0: has from, which the format does not know'])
  })

  it('offers the keys of a model, an element and a relation for completion, each with what it is for', () => {
    expect(Object.keys(schema.properties)).toEqual(expect.arrayContaining(['nodes', 'relations', 'views', 'sequences', 'metamodel']))
    for (const [key, property] of Object.entries(schema.properties)) expect(property.description, key).toMatch(/\S/)
    for (const name of ['C4Node', 'C4Relation']) {
      const definition = schema.definitions[name]
      expect(Object.keys(definition.properties)).toEqual(expect.arrayContaining(definition.required))
      for (const [key, property] of Object.entries(definition.properties)) {
        const described = property.$ref ? schema.definitions[property.$ref.split('/').pop()] : property
        expect(described.description, `${name}.${key}`).toMatch(/\S/)
      }
    }
    // The element types are a closed list, which VS Code offers as values.
    expect(schema.definitions.C4ElementType.enum).toEqual(expect.arrayContaining(['person', 'system', 'container', 'component']))
  })
})
