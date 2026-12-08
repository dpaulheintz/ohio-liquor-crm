import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isEosOnly } from '@/lib/eos-auth';
import { safeNextPath } from '@/lib/safe-next';

// Top-level routes of the (app) group (src/app/(app)). EOS-only emails may open only their extra_pages here.
const CRM_PREFIXES = ['/accounting', '/accounts', '/admin', '/assignments', '/contacts', '/visits'];

export async function updateSession(request: NextRequest) {
  // Barrel Arcade kids game: public page reached by QR code on the kids menu.
  const reqPath = request.nextUrl.pathname;
  // The (app) layout reads this to let EOS-only users open their profiles.extra_pages. Always
  // overwritten here, so a client can't supply its own.
  request.headers.set('x-hb-path', reqPath);
  if (reqPath === '/play' || reqPath.startsWith('/play/')) {
    return NextResponse.next({ request });
  }
  // Hines Zamboni Ride: public kids rink puzzle. No login, no data, never indexed.
  if (reqPath === '/zamboni' || reqPath.startsWith('/zamboni/')) {
    const res = NextResponse.next({ request });
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return res;
  }
  // Rusty Bucket Arcade sales demo: public, static, no auth. Scoped to exactly this prefix, not all of /demo.
  if (reqPath === '/demo/rusty-bucket-arcade' || reqPath.startsWith('/demo/rusty-bucket-arcade/')) {
    return NextResponse.next({ request });
  }

  // OHLQ Ops concept demo: public (no login, no access code), outside CRM auth entirely. Never indexed.
  if (reqPath === '/demo/ohlq' || reqPath.startsWith('/demo/ohlq/')) {
    const res = NextResponse.next({ request });
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return res;
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  // Public routes that don't require auth
  // /training/fraud: the "Scam or Legit?" fraud training (public link, no login).
  const publicRoutes = ['/login', '/auth/callback', '/samples', '/secret-shopper', '/training/fraud', '/api/'];
  const isPublicRoute = publicRoutes.some((route) => path.startsWith(route));

  // Redirect unauthenticated users to login
  // (?next= brings them back to the page they asked for, e.g. a barrel pick linked from an email)
  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    const next = path + request.nextUrl.search;
    url.pathname = '/login';
    url.search = '';
    if (path !== '/') url.searchParams.set('next', next);
    return NextResponse.redirect(url);
  }

  // Redirect authenticated users away from login (to ?next= when there is one)
  if (user && path === '/login') {
    const dest = new URL(safeNextPath(request.nextUrl.searchParams.get('next')), request.nextUrl.origin);
    return NextResponse.redirect(dest);
  }

  // Check user role for authenticated users accessing app routes
  if (user && !isPublicRoute && path !== '/pending-approval') {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, visible_pages, extra_pages')
      .eq('id', user.id)
      .single();

    if (profile?.role === 'pending') {
      const url = request.nextUrl.clone();
      url.pathname = '/pending-approval';
      return NextResponse.redirect(url);
    }

    const visiblePages: string[] | null = profile?.visible_pages ?? null;
    const extraPages: string[] = profile?.extra_pages ?? [];
    const inExtraPages = extraPages.some(ep => path === ep || path.startsWith(ep + '/'));

    // EOS-only emails live in /eos (the (app) layout checks this too, but layouts don't re-run on
    // client-side navigation, so the proxy enforces it for every CRM page).
    const isCrmPath = path === '/' || CRM_PREFIXES.some(p => path === p || path.startsWith(p + '/'));
    if (isEosOnly(user.email) && isCrmPath && !inExtraPages) {
      const url = request.nextUrl.clone();
      url.pathname = '/eos';
      return NextResponse.redirect(url);
    }

    if (visiblePages && visiblePages.length > 0) {
      // Restricted user — only allow their visible pages
      const allowed = visiblePages.some(vp => path === vp || path.startsWith(vp + '/'));
      if (!allowed) {
        const url = request.nextUrl.clone();
        url.pathname = visiblePages[0];
        return NextResponse.redirect(url);
      }
    } else {
      // Standard access — block non-admin users from admin routes, except pages granted in extra_pages
      if (path.startsWith('/admin') && profile?.role !== 'admin' && !inExtraPages) {
        const url = request.nextUrl.clone();
        url.pathname = '/';
        return NextResponse.redirect(url);
      }
    }
  }

  // If user is approved but on pending-approval page, redirect to home
  if (user && path === '/pending-approval') {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profile && profile.role !== 'pending') {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}
