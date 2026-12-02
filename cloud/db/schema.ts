import {sqliteTable,text,integer,index} from 'drizzle-orm/sqlite-core';
export const workspaceFiles=sqliteTable('workspace_files',{
id:text('id').primaryKey(),owner:text('owner').notNull(),name:text('name').notNull(),size:integer('size').notNull(),state:text('state').notNull(),created:integer('created').notNull(),expires:integer('expires').notNull()
},t=>[index('workspace_owner_expiry').on(t.owner,t.expires)]);
