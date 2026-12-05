import { AssignmentPayloadSchema } from './utils/assignmentShare.ts';

interface WorkerEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/assignment/validate' && request.method === 'POST') {
      if (request.headers.get('content-type')?.includes('application/json') !== true) {
        return Response.json({ ok: false, error: 'Content-Type must be application/json.' }, { status: 415 });
      }
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json({ ok: false, error: 'Malformed JSON.' }, { status: 400 });
      }
      const parsed = AssignmentPayloadSchema.safeParse(body);
      if (!parsed.success) {
        return Response.json(
          { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid assignment.' },
          { status: 400 },
        );
      }
      return Response.json({ ok: true, title: parsed.data.title });
    }

    if (url.pathname === '/api/assignment/validate') {
      return Response.json({ ok: false, error: 'Method not allowed.' }, { status: 405 });
    }

    return env.ASSETS.fetch(request);
  },
};
