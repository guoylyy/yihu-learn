import './env.js' // 先算好 LEARN_DB_URL
import { PrismaClient } from '@prisma/client'

export const prisma = new PrismaClient()

/** 单人模式（v0.1）：所有数据都记在这个人名下；v0.4 换成平台 user.id */
export const OWNER = 1
