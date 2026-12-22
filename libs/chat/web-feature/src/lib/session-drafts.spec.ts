import { SessionDrafts } from './session-drafts';

it('keeps unsent text scoped to a conversation and forgets deleted drafts', () => {
  const drafts = new SessionDrafts();
  expect(drafts.switchTo(1, 2, 'First')).toBe('');
  expect(drafts.switchTo(2, 1, 'Second')).toBe('First');
  expect(drafts.switchTo(1, null, '')).toBe('');
  drafts.remove(2);
  expect(drafts.switchTo(null, 2, 'Fresh')).toBe('');
  expect(drafts.switchTo(2, null, '')).toBe('Fresh');
  expect(drafts.switchTo(null, 1, '')).toBe('');
});

it('bounds inactive drafts in memory and forgets them on agent change', () => {
  const drafts = new SessionDrafts();
  for (let id = 1; id <= 25; id++) drafts.switchTo(id, id + 1, 'Draft');
  expect(drafts.switchTo(26, 1, '')).toBe('');
  drafts.clear();
  expect(drafts.switchTo(1, 25, '')).toBe('');
});
