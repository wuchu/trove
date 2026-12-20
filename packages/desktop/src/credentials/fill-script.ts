export interface FillValues {
  username: string;
  password: string;
}

export interface FillPoint {
  x: number;
  y: number;
}

function pointLiteral(point: FillPoint | null): string {
  return point ? `{ x: ${Math.round(point.x)}, y: ${Math.round(point.y)} }` : 'null';
}

/**
 * Shared page-side target resolution: pick the password input at the click
 * point when available, otherwise the first visible one, then derive the
 * username input from the same form (autocomplete, then type, then DOM order).
 */
function targetResolverSource(point: FillPoint | null): string {
  return `
    var point = ${pointLiteral(point)};
    var visible = function (el) { return !!el && el.getClientRects().length > 0; };
    var formOf = function (el) { return el && el.closest ? el.closest('form') : null; };
    var fromPoint = function () {
      if (!point) return null;
      var el = document.elementFromPoint(point.x, point.y);
      if (!el) return null;
      if (el.matches && el.matches('input[type=password]')) return el;
      var form = formOf(el);
      return form ? form.querySelector('input[type=password]') : null;
    };
    var passwords = Array.prototype.slice.call(document.querySelectorAll('input[type=password]'));
    var password = fromPoint() || passwords.filter(visible)[0] || passwords[0] || null;
    var username = null;
    if (password) {
      var scope = formOf(password) || document;
      var inputs = Array.prototype.slice.call(scope.querySelectorAll('input')).filter(function (el) {
        return el !== password && ['password', 'hidden', 'submit', 'button', 'checkbox', 'radio', 'file']
          .indexOf((el.type || '').toLowerCase()) === -1;
      });
      var before = inputs.filter(function (el) {
        return Boolean(password.compareDocumentPosition(el) & 2);
      });
      var auto = before.filter(function (el) {
        return (el.getAttribute('autocomplete') || '').toLowerCase().indexOf('username') >= 0;
      })[0];
      var typed = before.filter(function (el) {
        return ['email', 'tel', 'text', ''].indexOf((el.type || '').toLowerCase()) >= 0;
      });
      username = auto || typed[typed.length - 1] || before[before.length - 1] || null;
    }
  `;
}

export function buildFillScript(values: FillValues, point: FillPoint | null = null): string {
  return `(() => {
    try {
      ${targetResolverSource(point)}
      if (!password) return { ok: false, reason: 'no-password-field' };
      var setValue = function (el, value) {
        if (!el) return false;
        var descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
        if (descriptor && descriptor.set) descriptor.set.call(el, value);
        else el.value = value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      };
      var usernameFilled = username ? setValue(username, ${JSON.stringify(values.username)}) : false;
      setValue(password, ${JSON.stringify(values.password)});
      if (typeof password.focus === 'function') password.focus();
      return { ok: true, usernameFilled: usernameFilled };
    } catch (error) {
      return { ok: false, reason: 'fill-failed' };
    }
  })()`;
}

export function buildUsernameProbeScript(point: FillPoint | null = null): string {
  return `(() => {
    try {
      ${targetResolverSource(point)}
      return username && typeof username.value === 'string' ? username.value : null;
    } catch (error) {
      return null;
    }
  })()`;
}
