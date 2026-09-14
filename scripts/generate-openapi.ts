import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { z } from '../packages/contracts/node_modules/zod';
import {
  entitySchema,
  caseSchema,
  fieldSchema,
  reviewSchema,
  consentSchema,
  scenarioSchema,
  certificateSchema,
} from '../packages/contracts/src';
import {
  workflowInputs,
  workflowInputMap,
  domainEventSchema,
} from '../packages/contracts/src/workflows';
import {
  adminInputs,
  adminInputMap,
} from '../packages/contracts/src/administration';
const definitions = {
  ...workflowInputs,
  DomainEvent: domainEventSchema,
  LegalEntityInput: entitySchema,
  CaseInput: caseSchema,
  FieldInput: fieldSchema,
  FieldReviewInput: reviewSchema,
  ConsentInput: consentSchema,
  ScenarioInput: scenarioSchema,
  CertificateInput: certificateSchema,
  DemoCertificateInput: z.object({ documentId: z.uuid() }),
  ...adminInputs,
};
const inputMap: Record<string, string> = {
  ...workflowInputMap,
  'POST entities': 'LegalEntityInput',
  'POST icv-cases': 'CaseInput',
  'POST icv-cases/:id/fields': 'FieldInput',
  'PATCH fields/:id': 'FieldReviewInput',
  'POST icv-cases/:id/engagements': 'ConsentInput',
  'POST icv-cases/:id/scenarios': 'ScenarioInput',
  'POST icv-cases/:id/certificates': 'CertificateInput',
  'POST icv-cases/:id/demo-certificate': 'DemoCertificateInput',
  ...adminInputMap,
};
const paths: Record<string, any> = {};
for (const file of readdirSync('apps/api/src').filter((f) =>
  f.endsWith('.ts'),
)) {
  const source = readFileSync('apps/api/src/' + file, 'utf8');
  for (const match of source.matchAll(/@(Get|Post|Patch)\('([^']+)'\)/g)) {
    const controllers = [
      ...source.slice(0, match.index).matchAll(/@Controller\('([^']+)'\)/g),
    ];
    const prefix = controllers.at(-1)?.[1]?.replace(/^api\/v1\/?/, '') || '';
    const method = match[1].toLowerCase(),
      raw = (prefix ? prefix + '/' : '') + match[2],
      path = '/' + raw.replace(/:([A-Za-z]+)/g, '{$1}');
    const operation: any = {
      operationId: method + '_' + raw.replace(/[^a-z0-9]+/g, '_'),
      summary: raw.split('/').join(' '),
      security:
        raw.startsWith('auth/demo-') ||
        [
          'auth/configuration',
          'auth/login',
          'auth/callback',
          'health',
        ].includes(raw)
          ? []
          : [{ sessionCookie: [] }, { bearerAuth: [] }],
      responses: {
        [method === 'post' ? '201' : '200']: {
          description:
            'Successful response; see TypeScript contracts and API resource model',
        },
        '400': { $ref: '#/components/responses/Problem' },
        '401': { $ref: '#/components/responses/Problem' },
        '403': { $ref: '#/components/responses/Problem' },
        '404': { $ref: '#/components/responses/Problem' },
        '409': { $ref: '#/components/responses/Problem' },
      },
    };
    if (/\/demo(?:-|$)/.test(raw)) {
      operation.description =
        'Synthetic demo environment only; disabled when DEPLOYMENT_ENV=production. Uses approved evidence and draft September 2025 workbook rules. Never sends a MoIAT request, activates regulatory resources, creates an official CalculationRun, or issues a valid Certificate. CB actions require an active, unexpired, assigned engagement. Results are stored under demo.* audit events.';
    }
    operation.parameters = [...raw.matchAll(/:([A-Za-z]+)/g)].map((m) => ({
      in: 'path',
      name: m[1],
      required: true,
      schema: {
        type: 'string',
        ...(m[1].toLowerCase().endsWith('id') ? { format: 'uuid' } : {}),
      },
    }));
    if (method === 'get' && raw === 'icv-cases/:id/audit-events')
      operation.parameters.push({
        in: 'query',
        name: 'cursor',
        required: false,
        schema: { type: 'string', format: 'uuid' },
        description:
          'Last event ID from the previous batch. Returns up to 200 older events in descending sequence order.',
      });
    if (method !== 'get')
      operation.parameters.push({
        in: 'header',
        name: 'Idempotency-Key',
        required: false,
        schema: { type: 'string', pattern: '^[A-Za-z0-9_-]{16,128}$' },
        description:
          'Durable reservation for JSON mutations. An ambiguous pending result returns 409 and requires audit review.',
      });
    const input = inputMap[match[1].toUpperCase() + ' ' + raw];
    if (input)
      operation.requestBody = {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/' + input },
          },
        },
      };
    if (raw.endsWith('/documents'))
      operation.requestBody = {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['file', 'requirementKey'],
              properties: {
                file: { type: 'string', format: 'binary' },
                requirementKey: { type: 'string' },
              },
            },
          },
        },
      };
    if (raw.endsWith('/exports') || raw.endsWith('/download'))
      operation.responses['200'] = {
        description:
          'Authenticated file download; unavailable until virus scan succeeds',
        content: {
          [raw.endsWith('/exports')
            ? 'application/zip'
            : 'application/octet-stream']: {
            schema: { type: 'string', format: 'binary' },
          },
        },
      };
    if (raw.endsWith('/calculations') || raw.endsWith('/activate'))
      operation.description =
        'Returns 409 until a reviewed, effective formula and approved evidence are available.';
    (paths[path] ??= {})[method] = operation;
  }
}
const schemas = Object.fromEntries(
  Object.entries(definitions).map(([k, v]) => [
    k,
    z.toJSONSchema(v, { unrepresentable: 'any' }),
  ]),
);
const spec = {
  openapi: '3.1.0',
  info: {
    title: 'QeemahFlow preparation API',
    version: '0.2.0',
    description:
      'Generated route and input contracts for the local POC, including identity, reviews, resources, imports and retention. Case payloads include immutable evidence snapshots; use the repository models for nested response fields. Mutations using cookie auth require matching Origin. All business routes resolve persisted membership and case consent.',
  },
  servers: [{ url: '/api/v1' }],
  paths,
  components: {
    securitySchemes: {
      sessionCookie: { type: 'apiKey', in: 'cookie', name: 'qf_session' },
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      ...schemas,
      Problem: {
        type: 'object',
        required: ['type', 'title', 'status', 'detail', 'requestId'],
        properties: {
          type: { type: 'string' },
          title: { type: 'string' },
          status: { type: 'integer' },
          detail: { type: 'string' },
          requestId: { type: 'string' },
        },
      },
    },
    responses: {
      Problem: {
        description: 'RFC 9457-style error',
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/Problem' },
          },
        },
      },
    },
  },
};
// JSON is a valid YAML 1.2 document; avoids a second schema serialization dependency.
async function writeContract() {
  const options = await resolveConfig('openapi/openapi.yaml');
  writeFileSync(
    'openapi/openapi.yaml',
    await format(JSON.stringify(spec), { ...options, parser: 'yaml' }),
  );
}
void writeContract();
console.log(
  'Generated ' +
    Object.keys(paths).length +
    ' API paths and ' +
    Object.keys(schemas).length +
    ' input schemas.',
);
