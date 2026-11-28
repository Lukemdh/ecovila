// In-memory stand-in for the `notification_events` table, faithful to what the
// shared claim/retry code relies on: the unique (reservation_id, event_type)
// index on insert, and update/select filtered by eq()/is() so a compare-and-swap
// only lands while the row still matches.
type Row = Record<string, unknown>;
type Result = { data: unknown; error: unknown };

export function notificationEventsTable(rows: Row[]) {
  function filtered(
    filters: Array<(row: Row) => boolean>,
    run: (matches: Row[]) => Result,
    single = false,
  ) {
    const chain = {
      eq(column: string, value: unknown) {
        filters.push((row) => row[column] === value);
        return chain;
      },
      is(column: string, value: unknown) {
        filters.push((row) => (row[column] ?? null) === value);
        return chain;
      },
      in(column: string, values: unknown[]) {
        filters.push((row) => values.includes(row[column]));
        return chain;
      },
      select(_columns?: string) {
        return chain;
      },
      maybeSingle() {
        single = true;
        return Promise.resolve(execute());
      },
      single() {
        single = true;
        return Promise.resolve(execute());
      },
      then(
        onfulfilled?: (value: Result) => unknown,
        onrejected?: (reason: unknown) => unknown,
      ) {
        return Promise.resolve(execute()).then(onfulfilled, onrejected);
      },
    };

    function execute(): Result {
      const matches = rows.filter((row) => filters.every((filter) => filter(row)));
      const result = run(matches);
      if (!single) return result;
      const data = Array.isArray(result.data) ? result.data[0] ?? null : result.data;
      return { data, error: result.error };
    }

    return chain;
  }

  return {
    insert(payload: Row) {
      const duplicate = rows.some(
        (row) =>
          row.reservation_id === payload.reservation_id && row.event_type === payload.event_type,
      );
      if (duplicate) {
        return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate' } });
      }
      rows.push({ id: crypto.randomUUID(), attempt_count: 1, ...payload });
      return Promise.resolve({ data: null, error: null });
    },
    update(patch: Row) {
      return filtered([], (matches) => {
        matches.forEach((row) => Object.assign(row, patch));
        return { data: matches.map((row) => ({ ...row })), error: null };
      });
    },
    select(_columns: string) {
      return filtered([], (matches) => ({
        data: matches.map((row) => ({ ...row })),
        error: null,
      }));
    },
  };
}
