import { SERVER_HOST, SERVER_PORT } from './config';

export function buildOpenApiSpec(): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Design Studio Open-Source API (PPT + Visual Design Dual Workbench)',
      version: '2.0.0',
      description:
        'Agent-First HTTP REST + SSE API for managing commercial PPT decks (projects/) and visual design deliverables (design_projects/), 6-site aesthetic UI toolkits, zero-token anti-AI quality gates, and pluggable Agent Runners.',
      license: { name: 'MIT' },
    },
    servers: [{ url: `http://${SERVER_HOST}:${SERVER_PORT}` }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Optional Bearer Token enabled when PPT_STUDIO_API_TOKEN is set.',
        },
      },
    },
    paths: {
      '/api/health': {
        get: {
          summary: 'Health check and runtime capability report',
          responses: { '200': { description: 'Service status JSON' } },
        },
      },
      '/api/config': {
        get: {
          summary: 'Public non-secret server configuration',
          responses: { '200': { description: 'Active directories and default runner mode' } },
        },
      },
      '/api/runners': {
        get: {
          summary: 'List pluggable Runner Adapters (manual, cli-agent, direct-api, orca) and availability',
          responses: { '200': { description: 'Runner status array' } },
        },
      },
      '/api/events': {
        get: {
          summary: 'Server-Sent Events (SSE) stream for live job logs and project state changes',
          responses: { '200': { description: 'text/event-stream' } },
        },
      },
      '/api/orders': {
        get: {
          summary: 'List active projects and delivered archives',
          responses: { '200': { description: 'Orders and archived projects list' } },
        },
        post: {
          summary: 'Create a new PPT project (JSON or multipart/form-data with raw source files)',
          responses: { '201': { description: 'Created project detail and job handle' } },
        },
      },
      '/api/orders/{slug}': {
        get: {
          summary: 'Get full project details including skeleton, files, previews, and HANDOFF.md',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Project detail JSON' } },
        },
        patch: {
          summary: 'Update project brief, rules, style lock, template selection, or runner preferences',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Updated project detail JSON' } },
        },
      },
      '/api/orders/{slug}/skeleton': {
        put: {
          summary: 'Save structured 02_skeleton.json and sync 02_outline.md',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Updated project detail JSON' } },
        },
      },
      '/api/orders/{slug}/handoff': {
        post: {
          summary: 'Advance stage (skeleton | sample | sample-redo | full | revise), refresh HANDOFF.md, and dispatch runner',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Updated project detail and job JSON' } },
        },
      },
      '/api/orders/{slug}/gate': {
        post: {
          summary: 'Run deterministic zero-token anti-AI & geometry quality gate and advance stage',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Gate report and updated project JSON' } },
        },
      },
      '/api/orders/{slug}/deliver': {
        post: {
          summary: 'Mark project delivered (S7_DELIVERED) and run optional backup archive',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Delivery receipt JSON' } },
        },
      },
      '/api/templates': {
        get: {
          summary: 'List user drop-in templates, 8 built-in design skins, aesthetic kits, and SIL OFL font recipes',
          responses: { '200': { description: 'Template catalog JSON' } },
        },
      },
      '/api/templates/match': {
        post: {
          summary: 'Match templates, design skins, and font recipes using natural language query',
          responses: { '200': { description: 'Ranked template matches and recommended combo' } },
        },
      },
      '/api/toolkits': {
        get: {
          summary: 'List the 6 curated UI design sites (React Bits, Cult UI, Animate UI, Aceternity, Motion Primitives, Libraries.dev) and local production toolkits',
          responses: { '200': { description: 'Toolkit catalog JSON' } },
        },
      },
      '/api/toolkits/route': {
        post: {
          summary: '0-Token precision component router across all 6 UI design sites',
          responses: { '200': { description: 'Ranked component recommendations with install commands' } },
        },
      },
    },
  };
}
