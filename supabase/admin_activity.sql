-- Аудит входов. Выполнить после audit.sql и pilot_report.sql.
-- Только администратор; исходные записи аудита, IP, пароли и токены не выдаются.
create index if not exists vk_audit_login_actor_ts on vk_audit(actor_role,actor_id,ts desc) where action='login';

create or replace function vektor_admin_activity(
 p_token text,p_class text default null,p_days int default 30,
 p_history_role text default null,p_history_id int default null,p_offset int default 0
) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare uid int:=vk_auth(p_token,'teacher');
 days int:=least(greatest(coalesce(p_days,30),1),180);
 as_of timestamptz:=clock_timestamp(); since timestamptz:=as_of-make_interval(days=>days); result jsonb;
begin
 if not exists(select 1 from vk_teachers where id=uid and is_admin) then
  raise exception 'forbidden' using errcode='P0403';
 end if;
 if (p_history_role is null)<>(p_history_id is null) or
    (p_history_role is not null and p_history_role not in ('student','parent','tutor','teacher')) then
  raise exception 'invalid account';
 end if;
 p_class:=nullif(p_class,''); p_offset:=least(greatest(coalesce(p_offset,0),0),100000);

 with classes as (
   select id,name from vk_classes where grp='pilot' and (p_class is null or name=p_class)
 ), students as (
   select s.id,s.login,c.name class from vk_students s join classes c on c.id=s.class_id
 ), accounts as (
   select 'student'::text role,s.id,s.login,s.class from students s
   union all
   select a.role,a.id,
     case when strpos(a.email,'@')>0 then left(a.email,1)||'*** · #'||a.id else a.email end,
     (select string_agg(distinct s.class,', ' order by s.class) from vk_links l join students s on s.id=l.student_id
       where l.adult_id=a.id and l.kind=a.role)
   from vk_adults a where p_class is null or exists(select 1 from vk_links l join students s on s.id=l.student_id where l.adult_id=a.id and l.kind=a.role)
   union all
   select 'teacher',t.id,t.login,(select string_agg(c.name,', ' order by c.name) from classes c where c.id=any(t.class_ids))
   from vk_teachers t where p_class is null or exists(select 1 from classes c where c.id=any(t.class_ids))
 ), logins as (
   select a.role,a.id,l.ts from accounts a join vk_audit l on l.actor_role=a.role and l.actor_id=a.id
   where l.action='login' and l.ts>=since and l.ts<=as_of
 ), login_stats as (
   select role,id,count(*) login_count,count(distinct (ts at time zone 'Europe/Moscow')::date) login_days,
     min(ts) first_login,max(ts) last_login from logins group by role,id
 ), last_known_login as (
   select a.role,a.id,max(l.ts) last_known_login from accounts a join vk_audit l on l.actor_role=a.role and l.actor_id=a.id
   where l.action='login' and l.ts between as_of-interval '180 days' and as_of group by a.role,a.id
 ), learning as (
   select e.student_id,count(*) event_count,count(distinct (e.ts_server at time zone 'Europe/Moscow')::date) learning_days,
     max(e.ts_server) last_learning from vk_events e join students s on s.id=e.student_id
   where e.ts_server>=since and e.ts_server<=as_of group by e.student_id
 ), summary as (
   select a.*,coalesce(ls.login_count,0) login_count,coalesce(ls.login_days,0) login_days,
     ls.first_login,ls.last_login,k.last_known_login,
     case when a.role='student' then coalesce(e.event_count,0) end event_count,
     case when a.role='student' then coalesce(e.learning_days,0) end learning_days,e.last_learning
   from accounts a left join login_stats ls using(role,id) left join last_known_login k using(role,id)
   left join learning e on a.role='student' and e.student_id=a.id
 ), by_day as (
   select (ts at time zone 'Europe/Moscow')::date as day_key,count(*) logins,count(distinct (role,id)) accounts
   from logins group by 1
 ), calendar as (
   select g::date as day_key from generate_series((since at time zone 'Europe/Moscow')::date,
       (as_of at time zone 'Europe/Moscow')::date,interval '1 day') g
 ), history as (
   select l.ts,l.role,l.id,a.login,a.class from logins l join accounts a using(role,id)
   where p_history_role is null or (l.role=p_history_role and l.id=p_history_id)
 )
 select jsonb_build_object(
   'days',days,'since',since,'timezone','Europe/Moscow','audit_oldest',(select min(ts) from vk_audit where action='login' and ts between as_of-interval '180 days' and as_of),
   'total_accounts',(select count(*) from summary),
   'logged_accounts',(select count(*) from summary where login_count>0),
   'total_logins',(select count(*) from logins),
   'returning_accounts',(select count(*) from summary where login_days>1),
   'learning_students',(select count(*) from summary where event_count>0),
   'accounts',coalesce((select jsonb_agg(to_jsonb(s) order by s.login_count desc,s.last_login desc nulls last,s.role,s.id) from summary s),'[]'::jsonb),
   'daily',coalesce((select jsonb_agg(jsonb_build_object('day',c.day_key,'logins',coalesce(d.logins,0),'accounts',coalesce(d.accounts,0)) order by c.day_key) from calendar c left join by_day d using(day_key)),'[]'::jsonb),
   'history_total',(select count(*) from history),
   'history_offset',p_offset,
   'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.ts desc,h.role,h.id) from (
      select * from history order by ts desc,role,id limit 100 offset p_offset) h),'[]'::jsonb)
 ) into result;
 return result;
end $$;

revoke execute on function vektor_admin_activity(text,text,int,text,int,int) from public,anon,authenticated;
grant execute on function vektor_admin_activity(text,text,int,text,int,int) to anon,authenticated;
