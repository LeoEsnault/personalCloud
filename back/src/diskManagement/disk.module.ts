import { Module } from "@nestjs/common";
import { DiskController } from "./disk.controller";
import { DiskService } from "./disk.service";
import { AuthModule } from "../auth/auth.module";

@Module({
    imports: [AuthModule],
    controllers: [DiskController],
    providers: [DiskService]
})
export class DiskModule {}