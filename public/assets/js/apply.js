/* Mobetta Sites — preview application form.
   Saves to /api/lead, then opens a pre-filled email to joseph@joemobetta.com. */
(function () {
  'use strict';

  var form = document.getElementById('applyForm');
  var status = document.getElementById('formStatus');
  var submit = document.getElementById('applySubmit');
  var success = document.getElementById('successPanel');
  var successText = document.getElementById('successText');
  var mailtoAgain = document.getElementById('mailtoAgain');
  if (!form) return;

  var JOSEPH = 'joseph@joemobetta.com';
  var startedAt = Date.now();

  var FIELDS = ['business', 'what', 'city', 'phone', 'email', 'services', 'currentSite'];
  var LABELS = {
    business: 'Business name',
    what: 'What you do',
    city: 'City or town',
    phone: 'Phone',
    email: 'Email',
    services: 'Services',
    currentSite: 'Current website'
  };

  function el(name) { return form.elements[name]; }

  function setError(name, message) {
    var input = el(name);
    var err = form.querySelector('[data-error-for="' + name + '"]');
    if (input) {
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
    if (err) err.textContent = message || '';
  }

  function clearErrors() {
    FIELDS.forEach(function (name) { setError(name, ''); });
  }

  function readValues() {
    var out = {};
    FIELDS.forEach(function (name) {
      var input = el(name);
      out[name] = input ? String(input.value || '').trim() : '';
    });
    return out;
  }

  function validate(values) {
    var errors = {};
    if (!values.business) errors.business = 'Enter your business name.';
    if (!values.what) errors.what = 'Tell us what you do.';
    if (!values.city) errors.city = 'Enter your city or town.';

    var digits = values.phone.replace(/\D/g, '');
    if (!values.phone) errors.phone = 'Enter your phone number.';
    else if (!/^[0-9+(). \-xX]+$/.test(values.phone) || digits.length < 7) errors.phone = 'Enter a valid phone number.';

    if (!values.email) errors.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = 'Enter a valid email address.';

    return errors;
  }

  function buildMailto(values) {
    var subject = 'Free website preview: ' + (values.business || 'My business');
    if (values.city) subject += ' — ' + values.city;
    var lines = [
      'Hi Joseph,',
      '',
      'I want a free website preview for my business.',
      '',
      'Business name: ' + values.business,
      'What we do: ' + values.what,
      'City or town: ' + values.city,
      'Phone: ' + values.phone,
      'Email: ' + values.email,
      'Services: ' + (values.services || 'Not listed yet'),
      'Current website: ' + (values.currentSite || 'None'),
      '',
      'Logo and photos: I will send them after I approve the preview.',
      '',
      'Thanks!'
    ];
    return 'mailto:' + JOSEPH + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\r\n'));
  }

  function showStatus(kind, html) {
    status.className = 'form-status is-shown ' + (kind === 'ok' ? 'form-status--ok' : 'form-status--err');
    status.innerHTML = html;
  }

  function openMailto(url) {
    try {
      window.location.href = url;
    } catch (_) {
      /* the visible email button stays as a fallback */
    }
  }

  var busy = false;

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (busy) return;

    var values = readValues();
    clearErrors();
    var errors = validate(values);
    var firstBad = null;
    FIELDS.forEach(function (name) {
      if (errors[name]) {
        setError(name, errors[name]);
        if (!firstBad) firstBad = name;
      }
    });
    if (firstBad) {
      var badInput = el(firstBad);
      if (badInput) badInput.focus();
      showStatus('err', 'Please fix the highlighted fields.');
      return;
    }

    var mailto = buildMailto(values);
    var payload = {
      business: values.business,
      what: values.what,
      city: values.city,
      phone: values.phone,
      email: values.email,
      services: values.services,
      currentSite: values.currentSite,
      _ts: startedAt,
      _hp: form.elements._hp ? form.elements._hp.value : ''
    };

    busy = true;
    submit.disabled = true;
    submit.textContent = 'Sending…';
    showStatus('ok', 'Saving your request…');

    fetch('/api/lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function (res) {
        return res.json().catch(function () { return { ok: false }; }).then(function (data) {
          return { ok: res.ok && data && data.ok, data: data };
        });
      })
      .then(function (result) {
        if (!result.ok) {
          var message = (result.data && result.data.error) || 'We could not save your request online.';
          throw new Error(message);
        }
        form.style.display = 'none';
        success.classList.add('is-shown');
        successText.textContent = 'Joseph will call, text, or email you to confirm the details and start your preview. We also opened a ready-to-send email in your email app. If it did not open, use the button below, or call or text (816) 955-1803.';
        mailtoAgain.href = mailto;
        success.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(function () { openMailto(mailto); }, 250);
      })
      .catch(function (err) {
        var message = (err && err.message) || 'We could not save your request online.';
        showStatus(
          'err',
          message + ' <a href="' + mailto.replace(/"/g, '&quot;') + '">Send it by email instead</a> or call or text <a href="tel:+18169551803">(816) 955-1803</a>.'
        );
      })
      .then(function () {
        busy = false;
        submit.disabled = false;
        submit.textContent = 'Send my details';
      });
  });
})();
