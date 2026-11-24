Summary-:

File-:GeminiHelp.tsx,Route.ts,getClient,redisRatelimit,helpController,geminiAiHelper.ts

Workflow->On Frontend when user will find issue that he is not able to solve it then he is supposed to use this functionality.user will pase the issue with some
         info  if he wants then front file will call the below route 
         const response = await axios.post(`${import.meta.env.VITE_API_URL || 'http://localhost:4000/api'}/Aihelp`,{
                issueContent: issueUrl,  
            },
        This route leads to 
        Router.post('/Aihelp',Authentication,helperController)
        here Authentication middleware will check authenticity and passes the request to helperController.
        ==>export const helperController=async(req:Request,res:Response)=>{
                
                try{

                    const userId=(req.user as any)?._id
                    const {issueContent}=req.body
                    if(!issueContent || typeof issueContent!=='string'){
                    req.log.warn("Invalid issueContent");
                    return res.status(400).json({message:'Issue is not in correct format or have not reached to the controller'})
                    }
                    if(!userId){
                        req.log.warn("User ID missing");
                        return res.status(400).json({message:'User is not in correct format or have not reached to the controller'
                        })
                    }
                    const { allowed, remaining, retryAfter } = await attempt(`rate_limit:${userId}`);
                if (!allowed) {
                    return res.status(429).json({ message: "Slow down!", retryAfter });
                }
                const result=await GeminiHelp(userId,issueContent);
                SIMPLY CHECKS THE EDGE CASES and calls atempt function from redisRateLimiter.
                ==>import {getClient} from './getClient.js'

                    export interface SlidingWindowCounterConfig {
                        maxRequests: number;
                        windowSeconds: number;
                    }
                    export interface RateLimitResult {
                        allowed: boolean;
                        remaining:number|undefined;
                        limit: number;
                        retryAfter: number | null;
                    }

                    const DEFAULT_CONFIG: SlidingWindowCounterConfig = {
                        maxRequests: 10,
                        windowSeconds: 60,
                    };
                    export async function attempt(
                        key: string,
                        config: SlidingWindowCounterConfig = DEFAULT_CONFIG,
                    ): Promise<RateLimitResult> {
                        const redis = await getClient();
                        const { maxRequests, windowSeconds } = config;

                        const now = Math.floor(Date.now() / 1000);
                        const currentWindow = Math.floor(now / windowSeconds);
                        const previousWindow = currentWindow - 1;

                        // Hash tags ensure both keys map to the same cluster slot
                        const currentKey = `{${key}}:${currentWindow}`;
                        const previousKey = `{${key}}:${previousWindow}`;

                        const elapsed = (now % windowSeconds) / windowSeconds;

                        IN REDIS RATE LIMITER  it creates two interfacesSlidingWindowCounterConfig, RateLimitResult .Default config variable has set maxRequest,windowsSeconds  variables.The attempt function that we had improted at the first place requires key and config parameter which is done by using user_id
                        await attempt(`rate_limit:${userId}`);
                        Promise in the function defines how  function output should be.
                         const redis = await getClient();
                         redis client has been instantiated and  const { maxRequests, windowSeconds } = config; has been destructured so we  don't have to write
                         const maxRequests = config.maxRequests;
                            const windowSeconds = config.windowSeconds;
                            currentWindows and previousWIndows covers the one minute where application finds the total request happened.

                            const currentKey = `{${key}}:${currentWindow}`;
                             const previousKey = `{${key}}:${previousWindow}`;
                            currentKey = {${key}}:${currentWindow} and `previousKey = `{${key}}:${previousWindow}: Appends the window IDs to the base identifier (e.g., rate_limit:user123).Why the curly braces {...} matter: In a sharded Redis Cluster, keys are routed across 16,384 hash slots using a CRC16 hash of the key name. Wrapping ${key} in {...} tells Redis to hash only the substring inside the braces, guaranteeing that currentKey and previousKey always land on the exact same Redis node—preventing CROSSSLOT errors when the Lua script reads both keys simultaneously.
                            Elapsed time is used to find how much time has been passed in that one minute.

                            ==>const result = (await redis.eval(
                                    LUA_SCRIPT,
                                    2, // This is the numKeys
                                    currentKey,
                                    previousKey,
                                    maxRequests.toString(),
                                    windowSeconds.toString(),
                                    elapsed.toString()
                                )) as number[];

                                const allowed = result[0] === 1;
                                const remaining = result[1];

                                let retryAfter: number | null = null;
                                if (!allowed) {
                                    retryAfter = Math.max(1, Math.ceil(windowSeconds * (1 - elapsed)));
                                }

                                return {
                                    allowed,
                                    remaining,
                                    limit: maxRequests,
                                    retryAfter,
                                };
                            }
                           Gives LUa script to redis server 2 tells the number of key .
                           from resullt array the state is the user allowed ,how many request left.if the user is not allowed than a timer will wait ,in the end an  result object will be return.

                           ==>export const LUA_SCRIPT =`
                                local current_key = KEYS[1]
                                local previous_key = KEYS[2]
                                local max_requests = tonumber(ARGV[1])
                                local window_seconds = tonumber(ARGV[2])
                                local elapsed = tonumber(ARGV[3])

                                local prev_count = tonumber(redis.call('GET', previous_key) or '0') or 0
                                local current_count = tonumber(redis.call('GET', current_key) or '0') or 0

                                local weighted_prev = prev_count * (1 - elapsed)
                                local estimated = weighted_prev + current_count

                                if estimated >= max_requests then
                                return { 0, 0, math.floor(current_count) }
                                end

                                local new_count = redis.call('INCR', current_key)

                                if new_count == 1 then
                                redis.call('EXPIRE', current_key, window_seconds * 2)
                                end

                                local new_estimate = weighted_prev + new_count
                                local remaining = math.max(0, math.floor(max_requests - new_estimate))

                                return { 1, remaining, new_count }
                                `;
                                THIS SCRIPT DECLARE VARIABLE anduses windows size.
                                redis.call('INCR', current_key): Atomically increments the current window's counter by 1 (creating the key at 1 if it didn't exist) and returns the updated value.

                                    if new_count == 1 then redis.call('EXPIRE', current_key, window_seconds * 2):

                                        Sets the expiration timer only on the first request (new_count == 1) so subsequent requests don't keep resetting the TTL.

                                        Sets the TTL to window_seconds * 2 (e.g., 120s for a 60s window) because this bucket still needs to remain alive during the next window so it can serve as previous_key before Redis automatically evicts it from RAM.

                                    remaining: Subtracts the updated new_estimate from max_requests, floors it to an integer, and clamps it at 0 so remaining never displays a negative number.

                                    return { 1, remaining, new_count }: Returns 1 (allowed), the updated remaining quota, and the raw new_count back to Node.js.

                                    The LOGICCONTROLLER WILL GET THE OBJECT ABOUT API REQUEST allowed ,remaining.

                                     const result=await GeminiHelp(userId,issueContent);
                                     Logic controller call GeminiHelp to help user with their issue.

                                     Gemini ai helper function does what other ai api call do till now.create interface ,create zod schema object.interface is used to set function ouptut that we should expect from the function.function retrieve some information before calling the api.we have used gemini api docs but we should have used verevl ai sdk as it is almost similar regardless of api provider.in api call  we had set some parameter like temp,topK and we have set the structure that we want from this api call.that response is check agains zod schema zod schema can use parse or safeParse according to the comfortability.then zod passes the object it is sent to the logic controller which then sends it to the frontend.
                                     HEre as well we haven't used standard practice as well.


                                                        