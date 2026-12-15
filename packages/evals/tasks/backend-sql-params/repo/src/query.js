/** A minimal SELECT query builder. */
class Query {
  constructor(table) {
    this.table = table;
    this.conditions = [];
  }

  /** Add an equality condition. */
  where(field, value) {
    this.conditions.push(`${field} = '${value}'`);
    return this;
  }

  /** @returns {{ sql: string, params: unknown[] }} */
  build() {
    let sql = `SELECT * FROM ${this.table}`;
    if (this.conditions.length > 0) sql += ` WHERE ${this.conditions.join(' AND ')}`;
    return { sql, params: [] };
  }
}

export function select(table) {
  return new Query(table);
}
