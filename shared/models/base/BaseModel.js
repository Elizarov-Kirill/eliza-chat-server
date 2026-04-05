const db = require('../../config/database');

class BaseModel {
  constructor(tableName) {
    this.table = tableName;
    this.db = db;
    this.schema = null;
    this.defaultLimit = 100;
    this.defaultOffset = 0;
    this.softDelete = false;
    this.deletedColumn = 'is_deleted';
  }

  // 🔹 1. CRUD МЕТОДЫ
  async findById(id) {
    const query = `SELECT * FROM ${this.table} WHERE id = $1`;
    const result = await this.db.query(query, [id]);
    return result.rows[0] || null;
  }

  async findOne(conditions) {
    const { where, params } = this.buildWhereClause(conditions);
    const query = `SELECT * FROM ${this.table} ${where} LIMIT 1`;
    const result = await this.db.query(query, params);
    return result.rows[0] || null;
  }

async findOne(conditions) {
  const { where, params } = this.buildWhereClause(conditions);
  
  if (!where) {
    const query = `SELECT * FROM ${this.table} LIMIT 1`;
    const result = await this.db.query(query, []);
    return result.rows[0] || null;
  }
  
  const query = `SELECT * FROM ${this.table} ${where} LIMIT 1`;
  console.log('findOne query:', query, 'params:', params); // Для отладки
  
  const result = await this.db.query(query, params);
  return result.rows[0] || null;
}

  async create(data) {
    const keys = Object.keys(data);
    const values = Object.values(data);
    
    if (keys.length === 0) {
      throw new Error('No data provided for creation');
    }
    
    const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
    const query = `
      INSERT INTO ${this.table} (${keys.join(', ')})
      VALUES (${placeholders})
      RETURNING *
    `;
    
    console.log('Create query:', query); // Для отладки
    console.log('Create values:', values); // Для отладки
    
    const result = await this.db.query(query, values);
    return result.rows[0];
  }

  async update(id, data) {
    const keys = Object.keys(data);
    const values = Object.values(data);
    
    if (keys.length === 0) {
      throw new Error('No data provided for update');
    }
    
    const setClause = keys.map((key, i) => `${key} = $${i + 2}`).join(', ');
    const query = `
      UPDATE ${this.table}
      SET ${setClause}
      WHERE id = $1
      RETURNING *
    `;
    
    const result = await this.db.query(query, [id, ...values]);
    return result.rows[0];
  }

  async delete(id, hard = false) {
    if (hard || !this.softDelete) {
      const query = `DELETE FROM ${this.table} WHERE id = $1`;
      await this.db.query(query, [id]);
    } else {
      const query = `
        UPDATE ${this.table} 
        SET ${this.deletedColumn} = true, deleted_at = CURRENT_TIMESTAMP
        WHERE id = $1
      `;
      await this.db.query(query, [id]);
    }
    return true;
  }

  // 🔹 2. ПОИСК И ФИЛЬТРАЦИЯ
  async paginate(page = 1, perPage = 20, conditions = {}) {
    const offset = (page - 1) * perPage;
    const rows = await this.findAll(conditions, { limit: perPage, offset });
    const total = await this.count(conditions);
    
    return {
      data: rows,
      pagination: {
        page,
        perPage,
        total,
        totalPages: Math.ceil(total / perPage),
        hasNext: page * perPage < total,
        hasPrev: page > 1
      }
    };
  }

  async count(conditions = {}) {
    const { where, params } = this.buildWhereClause(conditions);
    const query = `SELECT COUNT(*) FROM ${this.table} ${where}`;
    const result = await this.db.query(query, params);
    return parseInt(result.rows[0].count, 10);
  }

  async exists(conditions) {
    const { where, params } = this.buildWhereClause(conditions);
    const query = `SELECT EXISTS(SELECT 1 FROM ${this.table} ${where})`;
    const result = await this.db.query(query, params);
    return result.rows[0].exists;
  }

  // 🔹 3. УТИЛИТЫ
  buildWhereClause(conditions) {
    if (!conditions || Object.keys(conditions).length === 0) {
      return { where: '', params: [] };
    }
    
    const keys = Object.keys(conditions);
    const params = [];
    const whereConditions = [];
    
    keys.forEach((key, i) => {
      if (conditions[key] !== undefined && conditions[key] !== null) {
        whereConditions.push(`${key} = $${i + 1}`);
        params.push(conditions[key]);
      }
    });
    
    if (whereConditions.length === 0) {
      return { where: '', params: [] };
    }
    
    return {
      where: `WHERE ${whereConditions.join(' AND ')}`,
      params
    };
  }

  async getSchema() {
    if (this.schema) return this.schema;
    
    const query = `
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns 
      WHERE table_name = $1
      ORDER BY ordinal_position
    `;
    
    const result = await this.db.query(query, [this.table]);
    this.schema = result.rows;
    return this.schema;
  }

  // 🔹 4. ТРАНЗАКЦИИ
  async transaction(callback) {
    return await this.db.transaction(callback);
  }

  async findOrCreate(conditions, defaults = {}) {
    const existing = await this.findOne(conditions);
    if (existing) {
      return existing;
    }
    return await this.create({ ...conditions, ...defaults });
  }

  async upsert(conditions, data) {
    const existing = await this.findOne(conditions);
    
    if (existing) {
      return await this.update(existing.id, data);
    } else {
      return await this.create({ ...conditions, ...data });
    }
  }

  // 🔹 5. Вспомогательные методы
  async updateWithTimestamp(id, data) {
    const { updated_at, ...cleanData } = data;
    
    const keys = Object.keys(cleanData);
    const values = Object.values(cleanData);
    
    if (keys.length === 0) {
      const query = `UPDATE ${this.table} SET updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`;
      const result = await this.db.query(query, [id]);
      return result.rows[0];
    }
    
    const setClause = keys.map((key, i) => `${key} = $${i + 2}`).join(', ');
    const query = `
      UPDATE ${this.table}
      SET ${setClause}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `;
    
    const result = await this.db.query(query, [id, ...values]);
    return result.rows[0];
  }

  // Новый метод для массовой вставки
  async bulkCreate(items) {
    if (!items || items.length === 0) {
      return [];
    }
    
    const keys = Object.keys(items[0]);
    const values = [];
    const placeholders = [];
    
    items.forEach((item, itemIndex) => {
      const itemValues = keys.map(key => item[key]);
      const itemPlaceholders = keys.map((_, i) => `$${itemIndex * keys.length + i + 1}`);
      
      values.push(...itemValues);
      placeholders.push(`(${itemPlaceholders.join(', ')})`);
    });
    
    const query = `
      INSERT INTO ${this.table} (${keys.join(', ')})
      VALUES ${placeholders.join(', ')}
      RETURNING *
    `;
    
    const result = await this.db.query(query, values);
    return result.rows;
  }
}

module.exports = BaseModel;