// Deleting an account with only Google asks for the email address typed back.
// Phones capitalise the first letter, so the match ignores case and the box
// asks the keyboard not to capitalise. Other fields (a page's name) keep it.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';

const SOURCE = readFileSync(new URL('../../dialog.js', import.meta.url), 'utf8');
const EMAIL = 'taosetoguchi@gmail.com';

class FakeElement {
  constructor() {
    this.hidden = true;
    this.disabled = false;
    this.textContent = '';
    this.value = '';
    this.attributes = new Map();
    this.listeners = new Map();
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  }

  addEventListener(type, listener) { this.listeners.set(type, listener); }
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
  focus() {}
  select() { this.selected = [0, this.value.length]; }
  setSelectionRange(start, end) { this.selected = [start, end]; }
}

function loadDialog({ touch = false } = {}) {
  const elements = new Map();
  const document = {
    getElementById: id => {
      if (!elements.has(id)) elements.set(id, new FakeElement());
      return elements.get(id);
    },
  };
  const context = {
    document,
    setTimeout: run => { run(); return 0; },
    clearTimeout() {},
    matchMedia: query => ({ matches: touch && query === '(hover: none) and (pointer: coarse)' }),
  };
  context.window = context;
  vm.runInNewContext(SOURCE, Object.assign(context, motionGlobals));
  return { Dialog: context.Dialog, input: elements.get('dialog-input'),
    confirm: elements.get('dialog-confirm') };
}

function type(input, text) {
  input.value = text;
  input.listeners.get('input')();
}

function askForEmail(Dialog) {
  Dialog.open({
    heading: 'Delete account', confirmLabel: 'Delete account',
    field: { label: 'Email address', value: '', mustMatch: EMAIL },
  });
}

describe('a field that has to be typed back', () => {
  it('unlocks when the phone capitalised the first letter', () => {
    const { Dialog, input, confirm } = loadDialog();
    askForEmail(Dialog);
    assert.equal(confirm.disabled, true);
    type(input, 'Taosetoguchi@gmail.com');
    assert.equal(confirm.disabled, false);
  });

  it('stays locked for a different address', () => {
    const { Dialog, input, confirm } = loadDialog();
    askForEmail(Dialog);
    type(input, 'taosetoguchi@gmail.co');
    assert.equal(confirm.disabled, true);
  });

  it('turns capitals off only for that kind of field', () => {
    const { Dialog, input } = loadDialog();
    askForEmail(Dialog);
    assert.equal(input.attributes.get('autocapitalize'), 'off');
    Dialog.open({ heading: 'Rename', confirmLabel: 'Save', field: { label: 'Title', value: '' } });
    assert.equal(input.attributes.has('autocapitalize'), false);
  });
});

// On iPhone a tap inside highlighted text only shows or hides the copy menu,
// so a name that opens all highlighted can't take the cursor anywhere.
describe('a name to change', () => {
  const rename = Dialog => Dialog.open({
    heading: 'Rename', confirmLabel: 'Rename', field: { label: 'Title', value: 'Midnight Train' },
  });

  it('opens with the cursor at the end on a touch screen', () => {
    const { Dialog, input } = loadDialog({ touch: true });
    rename(Dialog);
    assert.deepEqual(input.selected, [14, 14]);
  });

  it('opens all selected with a mouse, ready to type over', () => {
    const { Dialog, input } = loadDialog();
    rename(Dialog);
    assert.deepEqual(input.selected, [0, 14]);
  });
});
