import { BadRequestException } from '@nestjs/common';

const BLOCKED_HOSTS = new Set(['localhost', '0.0.0.0', '::1', '[::1]']);

function isPrivateIpOrHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host.startsWith('127.')) return true;
  if (host.startsWith('10.')) return true;
  if (host.startsWith('192.168.')) return true;
  if (host.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  return false;
}

export function assertValidExternalImageUrl(rawUrl: string): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    throw new BadRequestException('Image URL is required');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException('Invalid image URL format');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException('Image URL must use http or https protocol');
  }

  if (isPrivateIpOrHost(parsed.hostname)) {
    throw new BadRequestException('Private or local network image URLs are not allowed');
  }

  return parsed.toString();
}

export async function verifyExternalImageAccessible(rawUrl: string): Promise<{
  valid: boolean;
  accessible: boolean;
  url: string;
  contentType: string | null;
}> {
  const url = assertValidExternalImageUrl(rawUrl);

  try {
    let res = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(5000),
      redirect: 'follow',
    });

    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, {
        method: 'GET',
        headers: { Range: 'bytes=0-0' },
        signal: AbortSignal.timeout(5000),
        redirect: 'follow',
      });
    }

    if (!res.ok) {
      throw new BadRequestException(`Image URL returned HTTP ${res.status}`);
    }

    const contentType = res.headers.get('content-type')?.toLowerCase() ?? null;
    if (contentType && !contentType.startsWith('image/')) {
      throw new BadRequestException(
        `URL does not point to an image (content-type: ${contentType})`,
      );
    }

    return {
      valid: true,
      accessible: true,
      url,
      contentType,
    };
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }
    throw new BadRequestException('Could not reach or verify the external image URL');
  }
}
