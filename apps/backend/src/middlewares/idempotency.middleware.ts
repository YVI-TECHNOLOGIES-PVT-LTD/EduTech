import { Request, Response, NextFunction } from 'express';
import { supabase } from '../config/supabase';

const STALE_PROCESSING_MS = 60_000;

/**
 * Express middleware to enforce request idempotency via an Idempotency-Key header,
 * storing execution state in the public.request_tracking table.
 *
 * Only 2xx responses are cached as COMPLETED. 4xx/5xx responses and aborted requests
 * release the lock so clients can safely retry.
 */
export async function checkIdempotency(req: Request, res: Response, next: NextFunction) {
  const key = req.headers['idempotency-key'] as string;
  if (!key) {
    return next();
  }

  try {
    const { data, error } = await supabase
      .from('request_tracking')
      .select('*')
      .eq('idempotency_key', key)
      .maybeSingle();

    if (error) throw error;

    if (data) {
      if (data.status === 'PROCESSING') {
        const createdAtMs = data.created_at ? new Date(data.created_at).getTime() : 0;
        const isStale = createdAtMs > 0 && Date.now() - createdAtMs > STALE_PROCESSING_MS;
        if (!isStale) {
          return res
            .status(409)
            .json({ error: 'Request is already being processed. Please wait.' });
        }
        await supabase.from('request_tracking').delete().eq('idempotency_key', key);
      } else if (data.status === 'COMPLETED') {
        return res.status(data.response_code).json(data.response_body);
      }
    }

    const userId = (req as any).context?.user?.id || null;
    const { error: insErr } = await supabase.from('request_tracking').insert({
      idempotency_key: key,
      module: 'admission',
      operation: `${req.method} ${req.path}`,
      user_id: userId,
      status: 'PROCESSING',
      response_code: 200,
      response_body: {},
    });

    if (insErr) {
      if (insErr.code === '23505') {
        return res.status(409).json({ error: 'Duplicate idempotency key' });
      }
      throw insErr;
    }

    let settled = false;
    const releaseLock = () => {
      supabase
        .from('request_tracking')
        .delete()
        .eq('idempotency_key', key)
        .then(({ error: delErr }) => {
          if (delErr) console.error('[Idempotency] Lock release failed:', delErr.message);
        });
    };

    res.on('close', () => {
      if (!settled && !res.writableFinished) {
        settled = true;
        releaseLock();
      }
    });

    const originalJson = res.json;
    res.json = function (body: any) {
      res.json = originalJson;
      settled = true;

      if (res.statusCode >= 200 && res.statusCode < 300) {
        supabase
          .from('request_tracking')
          .update({
            status: 'COMPLETED',
            response_code: res.statusCode,
            response_body: body,
          })
          .eq('idempotency_key', key)
          .then(({ error: updErr }) => {
            if (updErr) console.error('[Idempotency] Update failed:', updErr.message);
          });
      } else {
        // Release lock on 4xx/5xx so failed requests can be safely retried
        releaseLock();
      }

      return originalJson.call(this, body);
    };

    next();
  } catch (err: any) {
    console.error('[Idempotency] Middleware exception:', err);
    next();
  }
}
