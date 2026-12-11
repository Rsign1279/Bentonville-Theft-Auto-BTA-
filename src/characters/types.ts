// Seams for the packages that build on the character runtime.
//  - C (src/characters/ragdoll.ts): a RagdollController takes over a rig on impact().
//  - G (src/characters/playerDriver.ts): a PlayerDriver poses the player's rig in drawPlayer().
// Both attach with SkinnedActors.setRagdoll() / setPlayerDriver(); without them
// struck people get the scripted tumble and the player stays on primitives.
import type {ImpactEvent,PlayerRig} from '../core/realismHooks';
import type {Player} from '../entities/player';
import type {Rig} from './pool';

export interface RagdollController {
  /** Ragdolls running now. */
  readonly active:number;
  /**
   * Takes the rig's bones from its current pose. true when it took the hit.
   * While it runs, the runtime places the rig's group (root motion of the
   * person) and skips clip sampling; the controller writes bone rotations.
   */
  start(rig:Rig,hit:ImpactEvent):boolean;
  /** One rendered frame. Return false when finished; the rig then goes back to clips. */
  step(rig:Rig,dt:number):boolean;
  /** The rig was handed to someone else or disposed mid-ragdoll. */
  release(rig:Rig):void;
}

export interface PlayerDriver {
  /**
   * Poses the player's rig from the gait (bones, IK, clip weights through
   * rig.action(name)). The rig is already dressed in the player's look and
   * its group is free for the driver to place. false keeps the primitive player.
   */
  draw(rig:Rig,player:Player,gait:PlayerRig,dt:number,time:number):boolean;
}
