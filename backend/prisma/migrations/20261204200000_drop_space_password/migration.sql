-- v0.2：登录改走以虎 One 统一登录，空间口令整套下线。
-- 一次性清掉口令哈希和旧会话密钥（只删这两条设置，课程、进度、笔记、输出、计划都不动；userId=1 的数据保持不变）。
-- 纯数据迁移，不改表结构：回滚到 v0.1 代码时库照样能用（只是要重新设口令）。
DELETE FROM "Setting" WHERE "key" IN ('auth.passwordHash', 'auth.sessionSecret');
