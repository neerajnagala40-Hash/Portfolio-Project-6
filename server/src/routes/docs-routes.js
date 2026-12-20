// Swagger UI at /api-docs and the raw spec at /api-docs.json.
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { buildOpenApiSpec } from '../docs/openapi.js';
import { SWAGGER_CSP } from '../middleware/security-headers.js';

export function createDocsRouter() {
  const router = express.Router();
  const spec = buildOpenApiSpec();

  router.get('/api-docs.json', function serveSpec(req, res) {
    res.json(spec);
  });

  // Swagger UI is a page (the rest of the API is JSON), so it gets a page CSP.
  router.use('/api-docs', function pagePolicy(req, res, next) {
    res.setHeader('Content-Security-Policy', SWAGGER_CSP);
    next();
  }, swaggerUi.serve, swaggerUi.setup(spec, {
    customSiteTitle: 'TripWeave API docs',
    swaggerOptions: {
      // Keeps the pasted token across reloads while trying the API.
      persistAuthorization: true,
      // Swagger UI would otherwise send the spec to an external validator.
      validatorUrl: null,
      tryItOutEnabled: true
    }
  }));
  return router;
}
