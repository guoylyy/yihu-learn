// 功能开关（部署时定，环境变量；业务设置仍然在 Setting 表）
//   FEATURE_QINIU=true  打开七牛（设置页的七牛配置块 + 测试连通接口）。默认关：七牛 v0.3 再做，代码先留着
export function features() {
  return { qiniu: process.env.FEATURE_QINIU === 'true' }
}
