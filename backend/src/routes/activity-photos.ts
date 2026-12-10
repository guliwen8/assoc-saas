import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import multer from 'multer';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 活动照片墙（activities 模块扩展，挂 /api/activities 下）。
 *
 * - 秘书处上传照片（multipart/form-data，字段 photo），存 backend/public/uploads/activities/
 * - 静态托管挂 /uploads（server.ts），URL 落 activity_photos.url
 * - 会员端/公开浏览：按活动取照片列表（活动已发布即可看，传播用）
 * - 校验：仅 jpeg/png/webp，单张 ≤ 5MB
 */

const UPLOAD_DIR = path.resolve(__dirname, '../../public/uploads/activities');
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SIZE = 5 * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[file.mimetype] ?? '.jpg';
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_SIZE },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      cb(new Error('INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

export function activityPhotosRouter(db: DB): Router {
  const r = Router();

  // 上传照片（秘书处，admin/staff 均可写——活动执行是staff职责）
  r.post('/:id/photos', requirePermission(true), upload.single('photo'), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const activity = await db.prepare(
      "SELECT id FROM activities WHERE id = ? AND tenant_id = ? AND status = 'published'"
    ).get(req.params.id, tenantId) as { id: string } | undefined;
    if (!activity) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'VALIDATION_ERROR', detail: 'PHOTO_REQUIRED' });
      return;
    }
    const url = `/uploads/activities/${file.filename}`;
    const caption = typeof req.body?.caption === 'string' ? req.body.caption : null;
    const id = crypto.randomUUID();
    await db.prepare(
      'INSERT INTO activity_photos (id, tenant_id, activity_id, url, uploaded_by, caption) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, tenantId, activity.id, url, req.tenantContext!.userId, caption);
    res.status(201).json({ id, url, caption });
  });

  // 秘书处：照片列表（管理用）
  r.get('/:id/photos', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const rows = await db.prepare(
      'SELECT id, url, caption, created_at FROM activity_photos WHERE activity_id = ? AND tenant_id = ? ORDER BY created_at DESC'
    ).all(req.params.id, tenantId);
    res.json(rows);
  });

  // 删除照片（admin 可写）
  r.delete('/photos/:photoId', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const row = await db.prepare(
      'SELECT id, url FROM activity_photos WHERE id = ? AND tenant_id = ?'
    ).get(req.params.photoId, tenantId) as { id: string; url: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    await db.prepare('DELETE FROM activity_photos WHERE id = ? AND tenant_id = ?').run(row.id, tenantId);
    // 尽力删文件（失败不影响接口）
    try { fs.unlinkSync(path.resolve(__dirname, '../../public', row.url.replace(/^\//, ''))); } catch { /* ignore */ }
    res.json({ ok: true });
  });

  // 公开浏览：活动照片墙（无需登录；活动已发布即可看，便于转发传播）
  r.get('/public/:id/photos', async (req: Request, res: Response) => {
    const row = await db.prepare(
      `SELECT p.id, p.url, p.caption, p.created_at FROM activity_photos p
       JOIN activities a ON a.id = p.activity_id
       WHERE p.activity_id = ? AND a.status = 'published'
       ORDER BY p.created_at ASC`
    ).all(req.params.id);
    res.json(row);
  });

  return r;
}

// multer 错误统一转 400
export function isMulterError(err: unknown): boolean {
  return !!err && typeof err === 'object' && 'code' in err && String((err as { code: unknown }).code).startsWith('LIMIT');
}
