import { forwardPhoneRequest } from '@/lib/phone-origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 25;

async function proxy(request: Request, context: {params: Promise<{path: string[]}>}) {
  const {path} = await context.params;
  return forwardPhoneRequest(request, '/api/' + path.join('/'), {
    env: {...process.env, PHONE_PREFERRED_HOST:'iris-relay.originstudio.co.kr'},
  });
}

export const GET = proxy;
export const POST = proxy;
export const OPTIONS = proxy;
