import { describe, expect, it } from 'vitest';
import { dateValue, findDateRange, findSingleDate, formatDate, formatRange, parseDate } from '../src/model/dates';

describe('dates', () => {
  it.each([
    ['Jan 2020', '2020-01'],
    ['January, 2020', '2020-01'],
    ['Sept. 2019', '2019-09'],
    ['01/2020', '2020-01'],
    ['2020-11', '2020-11'],
    ['2018', '2018'],
    ['Summer 2021', '2021-06'],
    ['Smarch 2020', ''],
  ])('parses %s', (input, out) => expect(parseDate(input)).toBe(out));

  it('finds ranges in many styles', () => {
    expect(findDateRange('Software Engineer | Jan 2020 – Present')).toMatchObject({ start: '2020-01', current: true });
    expect(findDateRange('01/2018 - 12/2019')).toMatchObject({ start: '2018-01', end: '2019-12', current: false });
    expect(findDateRange('2015-2019')).toMatchObject({ start: '2015', end: '2019' });
    expect(findDateRange('January 2021 - Present (4 years)')).toMatchObject({ start: '2021-01', current: true });
    expect(findDateRange('May 2019 to Current')).toMatchObject({ start: '2019-05', current: true });
    expect(findDateRange('Grew revenue 20% in 2021')).toBeNull();
  });

  it('finds single dates', () => {
    expect(findSingleDate('Expected May 2025')?.date).toBe('2025-05');
    expect(findSingleDate('no date here')).toBeNull();
  });

  it('formats dates and ranges', () => {
    expect(formatDate('2020-03')).toBe('Mar 2020');
    expect(formatDate('2020-03', 'MM/YYYY')).toBe('03/2020');
    expect(formatRange('2020-03', '', true)).toBe('Mar 2020 – Present');
    expect(formatRange('2016', '2020', false)).toBe('2016 – 2020');
    expect(formatRange('', '2020-05', false)).toBe('May 2020');
    expect(dateValue('2020-02')).toBeGreaterThan(dateValue('2020'));
  });
});
