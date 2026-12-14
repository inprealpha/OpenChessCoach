// Resolve this checkout at run time so the appendix can travel with the project.
import path from 'node:path'
import {pathToFileURL} from 'node:url'
export const root=path.resolve(process.env.OPEN_CHESS_COACH ?? '.')
export const load=name=>import(pathToFileURL(path.join(root,'packages/shared/src/'+name+'.ts')).href)
export const chess=await load('chess')
export const lines=await load('coach/explain')
export const search=await load('counterplay-search')
export const grader=await load('grader')
export const counterplay=await load('counterplay')
